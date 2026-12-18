const http = require('http');
const crypto = require('crypto');
const dataStore = require('./data-store');
const githubNotifier = require('./github-notifier');
const { getNewsSubscriptions, getFinanceSnapshot, saveFinanceSnapshot } = require('./database');
const { CHANNELS } = require('./config');
const { buildNewsPayload } = require('../webhook-pusher');
const { getActionButtons, buildAlertEmbed, buildApiStatusEmbed, buildSocialOsintEmbed } = require('./intel-interpreter');
const { syncFinanceToTelegram, syncEmbedsToTelegram, sendTelegramAlerts } = require('./telegram-bridge');

const MAX_BODY_SIZE = 1024 * 1024;

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(payload));
}

function safeEqual(a, b) {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function parseBody(rawBody, contentType) {
  if (!rawBody) return {};
  if ((contentType || '').includes('application/x-www-form-urlencoded')) {
    return Object.fromEntries(new URLSearchParams(rawBody));
  }
  return JSON.parse(rawBody);
}

module.exports = (client) => {
  const PORT = process.env.WEBHOOK_PORT || 3000;
  const SECRET = process.env.WEBHOOK_SECRET;

  const server = http.createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-GitHub-Event');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const reqPath = req.url.split('?')[0];

    if (req.method === 'GET' && reqPath === '/health') {
      const sources = ['crypto', 'exchange', 'fuel', 'news', 'gold', 'stock', 'macro', 'intel'];
      const status = {};
      for (const key of sources) {
        const getter = `get${key.charAt(0).toUpperCase() + key.slice(1)}`;
        const data = dataStore[getter]();
        status[key] = {
          updatedAt: data.updatedAt ? data.updatedAt.toISOString() : null,
          alive: !!data.updatedAt,
        };
      }
      status.server = { uptime: process.uptime() };
      sendJson(res, 200, status);
      return;
    }

    if (req.method === 'GET' && reqPath === '/api/snapshot') {
      if (SECRET) {
        const auth = (req.headers['authorization'] || '').trim();
        const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : auth;
        if (!safeEqual(token, SECRET)) {
          sendJson(res, 401, { error: 'Unauthorized' });
          return;
        }
      }
      const intel = dataStore.getIntel();
      const macro = dataStore.getMacro();
      sendJson(res, 200, {
        summary: dataStore.getSnapshotSummary(),
        raw: intel?.raw || macro?.raw || null,
        updatedAt: intel?.updatedAt || macro?.updatedAt || null,
      });
      return;
    }

    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'Only POST allowed' });
      return;
    }

    const isGithub = reqPath === '/webhook/github';

    if (!isGithub && SECRET) {
      const auth = (req.headers['authorization'] || '').trim();
      const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : auth;
      if (!safeEqual(token, SECRET)) {
        console.warn('Webhook auth failed: token mismatch');
        sendJson(res, 401, { error: 'Unauthorized' });
        return;
      }
    }

    const chunks = [];
    let bodySize = 0;
    req.on('data', chunk => {
      bodySize += chunk.length;
      if (bodySize > MAX_BODY_SIZE) {
        sendJson(res, 413, { error: 'Payload too large' });
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', async () => {
      if (res.headersSent) return;
      try {
        const rawBody = Buffer.concat(chunks).toString('utf8');
        const data = parseBody(rawBody, req.headers['content-type']);
        const handlers = {
          '/webhook/github': () => handleGithub(req, client, data),
          '/webhook/news': () => handleNewsWebhook(client, data),
          '/webhook/finance': () => handleFinanceWebhook(client, data),
          '/webhook/crypto': () => handleCryptoWebhook(data),
          '/webhook/xang': () => handleFuelWebhook(data),
          '/webhook/tygia': () => handleExchangeWebhook(data),
          '/webhook/gold': () => handleGoldWebhook(client, data),
          '/webhook/stock': () => handleStockWebhook(data),
          '/webhook/macro': () => handleMacroWebhook(client, data),
          '/webhook/intel': () => handleIntelWebhook(client, data),
        };
        const handler = handlers[reqPath];
        if (handler) {
          const result = await handler();
          sendJson(res, 200, result ?? { ok: true });
        } else {
          sendJson(res, 404, { error: 'Unknown webhook path' });
        }
      } catch (err) {
        console.error('Webhook error:', err);
        sendJson(res, 400, { error: err.message });
      }
    });
  });

  server.listen(PORT, () => {
    console.log(`Webhook server listening on port ${PORT}`);
  });

  return server;
};

async function handleGithub(req, client, data) {
  const githubEvent = req.headers['x-github-event'];
  if (githubEvent === 'push') {
    const targetChannel = process.env.GITHUB_CHANNEL || CHANNELS.ANNOUNCE;
    await githubNotifier.handleGithubPush(client, data, targetChannel);
  }
  return { ok: true };
}

async function upsertChannelMessage(client, channelId, slotKey, payload) {
  const channel = await client.channels.fetch(channelId);
  if (!channel) throw new Error(`Channel ${channelId} not found`);

  const snapKey = `msg:${slotKey}:${channelId}`;
  const saved = await getFinanceSnapshot(snapKey).catch(() => null);
  if (saved?.messageId && channel.messages?.fetch) {
    try {
      const existing = await channel.messages.fetch(saved.messageId);
      if (existing) {
        return await existing.edit(payload);
      }
    } catch (_) {
      // Message was deleted or inaccessible; send a fresh one below.
    }
  }

  const sent = await channel.send(payload);
  if (sent?.id) {
    await saveFinanceSnapshot(snapKey, { messageId: sent.id }).catch(() => {});
  }
  return sent;
}

async function handleNewsWebhook(client, data) {
  const { channel, items, content } = data;
  let payload;

  if (items && Array.isArray(items) && items.length > 0) {
    dataStore.setNews(items);
    const built = buildNewsPayload(items);
    if (built.embeds.length > 0) {
      payload = built;
    } else if (content) {
      payload = content.length > 1950 ? content.slice(0, 1950) + '...' : content;
    } else {
      throw new Error('No valid news items');
    }
  } else if (content) {
    payload = content.length > 1950 ? content.slice(0, 1950) + '...' : content;
    dataStore.setNews([{ title: 'Cập nhật tin tức', link: '#' }]);
  } else {
    throw new Error('Need items[] or content string');
  }

  let sent = 0;
  try {
    if (channel) {
      await upsertChannelMessage(client, channel, 'news', payload);
      sent = 1;
    } else {
      const subs = await getNewsSubscriptions();
      for (const sub of subs) {
        try {
          await upsertChannelMessage(client, sub.channel_id, 'news', payload);
          sent++;
        } catch (e) {
          console.error(`News webhook: failed to send to ${sub.channel_id}:`, e.message);
        }
      }
    }
  } catch (err) {
    console.error('News webhook error:', err);
    throw err;
  }
  return { ok: true, sent };
}

async function handleFinanceWebhook(client, data) {
  const { channel, content } = data;
  if (!content) throw new Error('Need content');
  const target = channel || process.env.FINANCE_CHANNEL || CHANNELS.FINANCE_PUSH;
  await upsertChannelMessage(client, target, 'finance', { content, components: getActionButtons('finance') });
  syncFinanceToTelegram(content).catch(() => {});
}

async function handleCryptoWebhook(data) {
  const { content } = data;
  if (!content) throw new Error('Need content');
  dataStore.setCrypto(content);
}

async function handleFuelWebhook(data) {
  const { content } = data;
  if (!content) throw new Error('Need content');
  dataStore.setFuel(content);
}

async function handleExchangeWebhook(data) {
  const { content } = data;
  if (!content) throw new Error('Need content');
  dataStore.setExchange(content);
}

async function handleGoldWebhook(client, data) {
  const { content, channel, silent } = data;
  if (!content) throw new Error('Need content');
  dataStore.setGold(content);
  if (!silent) {
    const target = channel || process.env.GOLD_CHANNEL || CHANNELS.FINANCE_PUSH;
    await upsertChannelMessage(client, target, 'gold', content);
  }
}

async function handleStockWebhook(data) {
  const { content } = data;
  if (!content) throw new Error('Need content');
  dataStore.setStock(content);
}

async function handleMacroWebhook(client, data) {
  const { content, embeds, raw, channel } = data;
  if (!content && !embeds?.length) throw new Error('Need content or embeds');
  dataStore.setMacro(content || '', raw || null, embeds || null);
  const target = channel || CHANNELS.MACRO_PUSH;
  const payload = embeds?.length
    ? { content: '', embeds, components: getActionButtons('macro') }
    : { content, components: getActionButtons('macro') };
  await upsertChannelMessage(client, target, 'macro', payload);
  if (embeds?.length) syncEmbedsToTelegram('macro', embeds).catch(() => {});
}

async function dispatchNewAlerts(client, alerts) {
  if (!Array.isArray(alerts) || alerts.length === 0) return;
  const saved = await getFinanceSnapshot('alerts:sent').catch(() => null);
  const seenList = Array.isArray(saved?.keys) ? saved.keys : [];
  const seenSet = new Set(seenList);

  const fresh = alerts.filter(a => a?.key && a?.text && !seenSet.has(a.key));
  if (fresh.length === 0) return;

  const alertChannel = await client.channels.fetch(CHANNELS.ALERTS);
  if (!alertChannel) return;

  await alertChannel.send({ embeds: [buildAlertEmbed(fresh)] });
  const updated = [...seenList, ...fresh.map(a => a.key)].slice(-100);
  await saveFinanceSnapshot('alerts:sent', { keys: updated }).catch(() => {});
}

async function handleIntelWebhook(client, data) {
  const { content, embeds, alerts, raw, channel } = data;
  if (!content && !embeds?.length) throw new Error('Need content or embeds');
  dataStore.setIntel(content || '', raw || null, embeds || null);
  const target = channel || CHANNELS.INTEL_PUSH;
  if (Array.isArray(embeds) && embeds.length > 1) {
    const channelTargets = embeds.length === 3
      ? [CHANNELS.INTEL_STRATEGIC || target, CHANNELS.INTEL_GEO || target, target]
      : embeds.map(() => target);
    const scopes = embeds.length === 3 ? ['strategic', 'geo', 'summary'] : embeds.map(() => 'summary');
    for (let i = 0; i < embeds.length; i++) {
      const payload = {
        content: '',
        embeds: [embeds[i]],
        components: getActionButtons(scopes[i]),
      };
      await upsertChannelMessage(client, channelTargets[i], `intel:${i}`, payload);
    }
  } else {
    const payload = embeds?.length
      ? { content: '', embeds, components: getActionButtons('summary') }
      : { content, components: getActionButtons('summary') };
    await upsertChannelMessage(client, target, 'intel', payload);
  }
  await dispatchNewAlerts(client, alerts).catch(e => console.error('Alert dispatch error:', e.message));
  await upsertChannelMessage(client, CHANNELS.ANNOUNCE, 'bot_status_apis', {
    content: '',
    embeds: [buildApiStatusEmbed(dataStore, raw)],
  }).catch(e => console.error('Bot status update error:', e.message));
  if (raw?.osintFeed && CHANNELS.OSINT_FEED) {
    const osintEmbed = buildSocialOsintEmbed(raw.osintFeed);
    await upsertChannelMessage(client, CHANNELS.OSINT_FEED, 'osint_feed', {
      content: '',
      embeds: [osintEmbed],
      components: getActionButtons('osint_feed'),
    }).catch(e => console.error('OSINT feed update error:', e.message));
    syncEmbedsToTelegram('osint_feed', [osintEmbed]).catch(() => {});
  }
  if (embeds?.length) syncEmbedsToTelegram('intel', embeds).catch(() => {});
  if (alerts?.length) sendTelegramAlerts(alerts).catch(() => {});
}

module.exports.upsertChannelMessage = upsertChannelMessage;
