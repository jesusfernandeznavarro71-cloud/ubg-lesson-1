import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, "..", process.env.DATA_DIR || "./data");
const STORE_FILE = path.join(DATA_DIR, "store.json");

const empty = () => ({ users: [], bots: [] });

async function read() {
  try {
    const raw = await fs.readFile(STORE_FILE, "utf8");
    const data = JSON.parse(raw);
    return { users: data.users || [], bots: data.bots || [] };
  } catch (err) {
    if (err.code === "ENOENT") return empty();
    throw err;
  }
}

async function write(data) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tmp = `${STORE_FILE}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2));
  await fs.rename(tmp, STORE_FILE);
}

export const store = {
  DATA_DIR,
  BOTS_DIR: path.join(DATA_DIR, "bots"),

  async list() {
    return read();
  },

  async getUsers() {
    return (await read()).users;
  },

  async getUserByName(username) {
    const u = (await read()).users.find(
      (x) => x.username.toLowerCase() === String(username).toLowerCase()
    );
    return u || null;
  },

  async getUserById(id) {
    return (await read()).users.find((x) => x.id === id) || null;
  },

  async createUser(user) {
    const data = await read();
    data.users.push(user);
    await write(data);
    return user;
  },

  async listBots(userId) {
    const data = await read();
    return userId ? data.bots.filter((b) => b.userId === userId) : data.bots;
  },

  async getBot(id) {
    return (await read()).bots.find((b) => b.id === id) || null;
  },

  async createBot(bot) {
    const data = await read();
    data.bots.push(bot);
    await write(data);
    return bot;
  },

  async updateBot(id, patch) {
    const data = await read();
    const bot = data.bots.find((b) => b.id === id);
    if (!bot) return null;
    Object.assign(bot, patch);
    await write(data);
    return bot;
  },

  async deleteBot(id) {
    const data = await read();
    const before = data.bots.length;
    data.bots = data.bots.filter((b) => b.id !== id);
    await write(data);
    return data.bots.length < before;
  },
};