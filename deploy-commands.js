const { REST, Routes, SlashCommandBuilder } = require('discord.js');
require('dotenv').config();

const commands = [
  new SlashCommandBuilder()
    .setName('help')
    .setDescription('Xem danh sach lenh cua HUMANITY-WATCH'),
  new SlashCommandBuilder()
    .setName('macro')
    .setDescription('Xem chi so kinh te vi mo (VIX, NFP, CPI) va diem rui ro'),
  new SlashCommandBuilder()
    .setName('intel')
    .setDescription('Xem giam sat nhan loai (E-4B, dong dat, bao tu, dan so, ISS)'),
  new SlashCommandBuilder()
    .setName('news')
    .setDescription('Xem tin tuc moi nhat hoac bat/tat nhan tin hang gio')
    .addStringOption(option =>
      option.setName('status')
        .setDescription('Xem ngay, bat hoac tat nhan tin tu dong')
        .setRequired(false)
        .addChoices(
          { name: 'Xem tin moi (Now)', value: 'now' },
          { name: 'Bat (On)', value: 'on' },
          { name: 'Tat (Off)', value: 'off' }
        )),
  new SlashCommandBuilder()
    .setName('crypto')
    .setDescription('Xem gia tien dien tu'),
  new SlashCommandBuilder()
    .setName('gold')
    .setDescription('Xem gia vang cac loai'),
  new SlashCommandBuilder()
    .setName('xang')
    .setDescription('Xem gia xang dau Petrolimex'),
  new SlashCommandBuilder()
    .setName('tygia')
    .setDescription('Xem ty gia ngoai te'),
  new SlashCommandBuilder()
    .setName('vnindex')
    .setDescription('Xem chi so VN-Index va cac ma bien dong trong ngay'),
  new SlashCommandBuilder()
    .setName('webhook-status')
    .setDescription('Xem trang thai hoat dong cua cac nguon du lieu'),
  new SlashCommandBuilder()
    .setName('ask')
    .setDescription('Hoi tro ly AI bat ky dieu gi')
    .addStringOption(option =>
      option.setName('question')
        .setDescription('Cau hoi cua ban')
        .setRequired(true)),
  new SlashCommandBuilder()
    .setName('saeed')
    .setDescription('Tro chuyen voi Saeed Ziaten (Fiery Owl)')
    .addStringOption(option =>
      option.setName('noidung')
        .setDescription('Noi dung tro chuyen')
        .setRequired(true)),
  new SlashCommandBuilder()
    .setName('remind')
    .setDescription('Dat nhac nho')
    .addStringOption(option =>
      option.setName('time')
        .setDescription('Thoi gian (VD: 30m, 1h, 14:30)')
        .setRequired(true))
    .addStringOption(option =>
      option.setName('message')
        .setDescription('Noi dung nhac nho')
        .setRequired(true)),
  new SlashCommandBuilder()
    .setName('wiki')
    .setDescription('Tra cuu Wikipedia')
    .addStringOption(option =>
      option.setName('query')
        .setDescription('Tu khoa tim kiem')
        .setRequired(true)),
  new SlashCommandBuilder()
    .setName('define')
    .setDescription('Tra tu dien tieng Anh')
    .addStringOption(option =>
      option.setName('word')
        .setDescription('Tu can tra')
        .setRequired(true)),
  new SlashCommandBuilder()
    .setName('search')
    .setDescription('Tim kiem thong tin tren web')
    .addStringOption(option =>
      option.setName('query')
        .setDescription('Tu khoa tim kiem')
        .setRequired(true)),
  new SlashCommandBuilder()
    .setName('lang')
    .setDescription('Chon ngon ngu hien thi (Tieng Viet / English)')
    .addStringOption(option =>
      option.setName('language')
        .setDescription('Ngon ngu / Language')
        .setRequired(true)
        .addChoices(
          { name: 'Tiếng Việt (vi)', value: 'vi' },
          { name: 'English (en)', value: 'en' }
        )),
].map(cmd => cmd.toJSON());

const RETRY_DELAY_MS = 3000;
const MAX_RETRIES = 3;

async function deployCommands() {
  if (!process.env.DISCORD_TOKEN || !process.env.CLIENT_ID) {
    throw new Error('Thieu DISCORD_TOKEN hoac CLIENT_ID trong .env');
  }
  const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
  let lastError;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      console.log(`Dang dang ky ${commands.length} slash commands (lan ${attempt}/${MAX_RETRIES})...`);
      await rest.put(
        Routes.applicationCommands(process.env.CLIENT_ID),
        { body: commands },
      );
      console.log('Da dang ky thanh cong slash commands!');
      return;
    } catch (error) {
      lastError = error;
      console.error(`Loi dang ky commands (lan ${attempt}):`, error.message);
      if (attempt < MAX_RETRIES) {
        console.log(`Thu lai sau ${RETRY_DELAY_MS / 1000}s...`);
        await new Promise(r => setTimeout(r, RETRY_DELAY_MS));
      }
    }
  }
  throw new Error(`That bai dang ky slash commands sau ${MAX_RETRIES} lan thu: ${lastError?.message || 'Unknown error'}`);
}

if (require.main === module) {
  deployCommands().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}

module.exports = { commands, deployCommands };
