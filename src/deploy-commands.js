import "dotenv/config";
import { REST, Routes } from "discord.js";
import { readdir } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Registers slash commands with Discord.
 * - If GUILD_ID is set, commands update instantly in that server (best for dev).
 * - Otherwise commands are registered globally (can take up to ~1h to appear).
 *
 * Run once after adding/editing commands:  npm run deploy-commands
 */
async function main() {
  const { DISCORD_TOKEN, CLIENT_ID, GUILD_ID } = process.env;

  if (!DISCORD_TOKEN || !CLIENT_ID) {
    console.error("[fatal] DISCORD_TOKEN and CLIENT_ID must be set in .env");
    process.exit(1);
  }

  const commands = [];
  const commandsDir = path.join(__dirname, "commands");

  let files = [];
  try {
    files = await readdir(commandsDir);
  } catch {
    console.warn("[deploy] No commands directory found.");
  }

  for (const file of files.filter((f) => f.endsWith(".js"))) {
    const mod = await import(pathToFileURL(path.join(commandsDir, file)).href);
    if (mod.data) commands.push(mod.data.toJSON());
  }

  const rest = new REST({ version: "10" }).setToken(DISCORD_TOKEN);

  try {
    if (GUILD_ID) {
      await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body: commands });
      console.log(`[deploy] Registered ${commands.length} guild command(s) in ${GUILD_ID}.`);
    } else {
      await rest.put(Routes.applicationCommands(CLIENT_ID), { body: commands });
      console.log(`[deploy] Registered ${commands.length} global command(s).`);
    }
  } catch (err) {
    console.error("[deploy] Failed to register commands:", err);
    process.exit(1);
  }
}

main();