const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, downloadMediaMessage } = require("@whiskeysockets/baileys");
const pino = require("pino");
const fs = require("fs");
const axios = require("axios");
const { exec } = require("child_process");

const config = { botName: "SILENT KASHI MD", ownerName: "Kashi King HK 0100", ownerNumber: "92xxxxxxxxxx", prefix: ".", mode: "public" };
let db = { ban: [], sudo: [], welcome: {}, antilink: {}, autoreact: {} };
if (fs.existsSync("./db.json")) db = JSON.parse(fs.readFileSync("./db.json"));
const saveDb = () => fs.writeFileSync("./db.json", JSON.stringify(db, null, 2));
let set = require("./settings");
if (fs.existsSync("./settings.json")) set = {...set, ...JSON.parse(fs.readFileSync("./settings.json"))};
const saveSet = () => fs.writeFileSync("./settings.json", JSON.stringify(set, null, 2));
const msgStore = {};
const pick = a => a[Math.floor(Math.random() * a.length)];

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState("session");
  const { version } = await fetchLatestBaileysVersion();
  const sock = makeWASocket({ version, auth: state, logger: pino({ level: "silent" }) });
  sock.ev.on("creds.update", saveCreds);
  sock.ev.on("connection.update", ({ connection, lastDisconnect }) => {
    if (connection === "open") console.log(config.botName + " CONNECTED");
    if (connection === "close" && lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut) startBot();
  });
  sock.ev.on("call", async (calls) => { if (!set.anticall) return; for (let c of calls) { await sock.rejectCall(c.id, c.from); await sock.sendMessage(c.from, {text:set.anticallmsg}); } });
  sock.ev.on("messages.update", async (updates) => {
    for (let u of updates) {
      const old = msgStore[u.key.id]; if (!old) continue;
      const target = set.delpath === "inbox" || set.editpath === "inbox" ? (set.ownernumber + "@s.whatsapp.net") : u.key.remoteJid;
      if (set.antidelete && u.update?.message === null) await sock.sendMessage(target, {text:"Anti-Delete:\n" + old});
      const edited = u.update?.message?.protocolMessage?.editedMessage?.conversation;
      if (set.antiedit && edited) await sock.sendMessage(target, {text:"Anti-Edit:\nPurana: " + old + "\nNaya: " + edited});
    }
  });
  sock.ev.on("group-participants.update", async ({ id, participants, action }) => {
    if (!set.welcome && !set.goodbye && !db.welcome[id]) return;
    for (let user of participants) await sock.sendMessage(id, { text: (action === "add" ? set.setwelcome : set.setgoodbye).replace("@user", "@" + user.split("@")[0]), mentions: [user] });
  });

  sock.ev.on("messages.upsert", async ({ messages }) => {
    const m = messages[0];
    if (!m.message) return;
    const from = m.key.remoteJid;
    const isGroup = from.endsWith("@g.us");
    const sender = m.key.fromMe ? sock.user.id.split(":")[0] + "@s.whatsapp.net" : (isGroup ? m.key.participant : from);
    const body = m.message.conversation || m.message.extendedTextMessage?.text || m.message.imageMessage?.caption || "";
    if (body) msgStore[m.key.id] = body;
    if (from === "status@broadcast") { if (set.statusview) await sock.readMessages([m.key]); if (set.statuslike) await sock.sendMessage(from, {react:{text:pick(set.reactemojis), key:m.key}}, {statusJidList:[sender]}); return; }
    if (set.autoread) await sock.readMessages([m.key]);
    if (set.online) await sock.sendPresenceUpdate("available", from);
    if (set.recording) await sock.sendPresenceUpdate("recording", from);
    if (set.typing) await sock.sendPresenceUpdate("composing", from);
    const reply = text => sock.sendMessage(from, { text }, { quoted: m });

    if (isGroup && (db.antilink[from] || set.antilink !== "off") && body.includes("chat.whatsapp.com") && !m.key.fromMe) {
      await sock.sendMessage(from, { delete: m.key });
      return reply("Link bhejna mana hai!");
    }
    if (db.autoreact && (db.autoreact[from] || set.autoreact) && !m.key.fromMe) { try { await sock.sendMessage(from, { react: { text: pick(m.key.fromMe ? set.owneremojis : set.reactemojis), key: m.key } }); } catch(e){} }
    if (!body.startsWith(config.prefix)) return;
    const args = body.slice(config.prefix.length).trim().split(/ +/);
    const command = args.shift().toLowerCase();
    const text = args.join(" ");
    const isOwner = m.key.fromMe || sender.includes(config.ownerNumber) || db.sudo.includes(sender);
    config.mode = set.mode; config.prefix = set.prefix;
    if (set.mode === "private" && !isOwner) return;
    if (set.mode === "inbox" && isGroup && !isOwner) return;
    if (db.ban.includes(sender) && !isOwner) return reply("Tum ban ho!");

    let groupMeta, isAdmin = false, isBotAdmin = false;
    if (isGroup) {
      groupMeta = await sock.groupMetadata(from);
      isAdmin = !!groupMeta.participants.find(p => p.id === sender)?.admin || isOwner;
      isBotAdmin = !!groupMeta.participants.find(p => p.id === sock.user.id.split(":")[0] + "@s.whatsapp.net")?.admin;
    }
    const mentioned = m.message.extendedTextMessage?.contextInfo?.mentionedJid?.[0];
    const quoted = m.message.extendedTextMessage?.contextInfo?.quotedMessage;

    try {
      switch (command) {
        case "menu": case "help":
          reply("꧁༺ *SILENT KASHI MD* ༻꧂\nOwner: " + config.ownerName + "\n\n*MAIN:* .ping .alive .owner .runtime\n*OWNER:* .ban .unban .sudo .delsudo .mode .setprefix .restart\n*GROUP:* .kick .add .promote .demote .tagall .hidetag .mute .unmute .antilink on/off .welcome on/off\n*FUN:* .joke .quote .truth .dare .love\n*TOOLS:* .calculator .password .weather .translate\n*ISLAMIC:* .quran .hadith .dua\n*STICKER:* .sticker (photo par reply karke)");
          break;
        case "ping": reply("Pong! Silent Kashi MD Online"); break;
        case "alive": reply("Yes, main zinda hun. Silent Kashi MD"); break;
        case "owner": reply("Owner: " + config.ownerName); break;
        case "runtime": reply("Bot chal raha hai: " + Math.floor(process.uptime() / 60) + " minute se"); break;

        case "ban": if (!isOwner || !mentioned) return reply("Sirf owner, bande ko mention karo"); db.ban.push(mentioned); saveDb(); reply("Ban kar diya"); break;
        case "unban": if (!isOwner || !mentioned) return reply("Sirf owner, bande ko mention karo"); db.ban = db.ban.filter(x => x !== mentioned); saveDb(); reply("Unban kar diya"); break;
        case "sudo": if (!isOwner || !mentioned) return reply("Sirf owner, bande ko mention karo"); db.sudo.push(mentioned); saveDb(); reply("Sudo bana diya"); break;
        case "delsudo": if (!isOwner || !mentioned) return reply("Sirf owner, bande ko mention karo"); db.sudo = db.sudo.filter(x => x !== mentioned); saveDb(); reply("Sudo hata diya"); break;
        case "mode": if (!isOwner) return reply("Sirf owner!"); config.mode = text || "public"; set.mode = config.mode; saveSet(); reply("Mode: " + config.mode); break;
        case "setprefix": if (!isOwner || !text) return reply("Sirf owner! Misal: .setprefix !"); config.prefix = text[0]; reply("Prefix: " + config.prefix); break;
        case "restart": if (!isOwner) return reply("Sirf owner!"); await reply("Restart ho raha hai, Termux mein dobara node index.js chalana"); process.exit(0); break;

        case "kick": case "promote": case "demote":
          if (!isGroup || !isAdmin || !isBotAdmin || !mentioned) return reply("Group mein admin + bot admin + mention lazmi hai");
          await sock.groupParticipantsUpdate(from, [mentioned], command === "kick" ? "remove" : command); reply("Ho gaya"); break;
        case "add":
          if (!isGroup || !isAdmin || !isBotAdmin || !text) return reply("Misal: .add 923xxxxxxxxx");
          await sock.groupParticipantsUpdate(from, [text.replace(/\D/g, "") + "@s.whatsapp.net"], "add"); reply("Add karne ki koshish ho gayi"); break;
        case "mute": if (!isGroup || !isAdmin) return reply("Sirf admin"); await sock.groupSettingUpdate(from, "announcement"); reply("Group mute"); break;
        case "unmute": if (!isGroup || !isAdmin) return reply("Sirf admin"); await sock.groupSettingUpdate(from, "not_announcement"); reply("Group unmute"); break;
        case "tagall": case "hidetag":
          if (!isGroup || !isAdmin) return reply("Sirf admin");
          const ids = groupMeta.participants.map(p => p.id);
          await sock.sendMessage(from, { text: command === "tagall" ? (text || "Tag All") + "\n" + ids.map(i => "@" + i.split("@")[0]).join(" ") : (text || "Hidetag"), mentions: ids }); break;
        case "antilink": case "linkdelete":  db.antilink[from] = text !== "off"; set.antilink = text; saveSet(); saveDb(); reply("Antilink: " + text); break;
        case "autoreact":  db.autoreact = db.autoreact || {}; db.autoreact[from] = text === "on"; set.autoreact = text === "on"; saveSet(); saveDb(); reply("Auto React: " + text); break;
        case "welcome":  db.welcome[from] = text === "on"; set.welcome = text === "on"; saveSet(); saveDb(); reply("Welcome: " + text); break;

        case "joke": reply(pick(["Teacher: Homework kyun nahi kiya? Student: Sir, light chali gayi thi, andhere mein neend aa gayi.", "Doctor: Tumhein araam ki sakht zaroorat hai. Mareez: To phir bill bhi araam se dunga."])); break;
        case "quote": reply(pick(["محبت لفظوں کی محتاج نہیں ہوتی، کچھ کہانیاں خاموشی میں بھی مکمل ہوتی ہیں", "Waqt sab ko badal deta hai, bas sabr rakhna seekho."])); break;
        case "truth": reply(pick(["Sach batao, last time jhoot kab bola tha?", "Tumhari sab se bari kamzori kya hai?"])); break;
        case "dare": reply(pick(["Apni DP 1 ghante ke liye funny wali lagao", "Group mein apni awaz mein salaam bhejo"])); break;
        case "love": reply("Love Meter: " + Math.floor(Math.random() * 101) + "%"); break;
        case "calculator": case "calc":
          if (!/^[0-9+\-*/(). ]+$/.test(text)) return reply("Misal: .calculator 5+5*2");
          reply("Jawab: " + Function("return (" + text + ")")()); break;
        case "password": reply("Password: " + Math.random().toString(36).slice(2, 10) + Math.floor(Math.random() * 99)); break;
        case "weather": {
          const r = await axios.get("https://wttr.in/" + encodeURIComponent(text || "Multan") + "?format=3");
          reply(String(r.data)); break; }
        case "translate": {
          const r = await axios.get("https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=ur&dt=t&q=" + encodeURIComponent(text));
          reply(r.data[0].map(x => x[0]).join("")); break; }
        case "quran": {
          const n = Math.floor(Math.random() * 6236) + 1;
          const r = await axios.get("https://api.alquran.cloud/v1/ayah/" + n + "/ur.jalandhry");
          reply(r.data.data.text + "\n\n" + r.data.data.surah.name + " : " + r.data.data.numberInSurah); break; }
        case "hadith": reply("Amaal ka daromadar niyyaton par hai. (Bukhari)"); break;
        case "dua": reply("Ya Allah, hamare dilon ko sukoon, rizq mein barkat aur zindagi mein asani ata farma. Ameen"); break;

        case "sticker": {
          const mediaMsg = m.message.imageMessage ? m : (quoted?.imageMessage ? { key: m.key, message: quoted } : null);
          if (!mediaMsg) return reply("Photo bhejo ya photo par reply karke .sticker likho");
          const buffer = await downloadMediaMessage(mediaMsg, "buffer", {});
          fs.writeFileSync("temp.jpg", buffer);
          exec("ffmpeg -y -i temp.jpg -vf scale=512:512 temp.webp", async (e) => {
            if (e) return reply("Sticker nahi bana");
            await sock.sendMessage(from, { sticker: fs.readFileSync("temp.webp") }, { quoted: m });
          });
          break; }

        case "settings": case "setting":
          reply("╭──「 ⚙️ *"+set.botname+" Settings* 」\n│ *General:* .welcome on/off .goodbye on/off .setwelcome .setgoodbye\n│ *Anti:* .antiedit .editpath .antilink on/warn/delete/off .antidelete .anticall .anticallmsg\n│ *Auto:* .autoread .recording .typing .statusview .statuslike .autoreact .online\n│ *Users:* .ban .unban .banlist .sudo .delsudo .listsudo\n│ *Bot:* .mode .prefix .botname .ownername .ownernumber .description .botdp .stickername .delpath .reactemojis .owneremojis\n│\n│ Welcome: "+set.welcome+"\n│ Goodbye: "+set.goodbye+"\n│ Anti-Edit: "+set.antiedit+"\n│ Anti-Link: "+set.antilink+"\n│ Anti-Delete: "+set.antidelete+"\n│ Anti-Call: "+set.anticall+"\n│ Auto-Read: "+set.autoread+"\n│ Auto-React: "+set.autoreact+"\n│ Auto-Typing: "+set.typing+"\n│ Always Online: "+set.online+"\n│ Mode: "+set.mode+"\n│ Prefix: "+set.prefix+"\n╰───────────────");
          break;
        case "goodbye": case "antiedit": case "antidelete": case "anticall": case "autoread": case "recording": case "typing": case "statusview": case "statuslike": case "online":
          if (!isOwner) return reply("Sirf owner!"); set[command] = text === "on"; saveSet(); reply(command + ": " + text); break;
        case "setwelcome": if (!isOwner) return reply("Sirf owner!"); set.setwelcome = text; saveSet(); reply("Setwelcome save ho gaya"); break;
        case "setgoodbye": if (!isOwner) return reply("Sirf owner!"); set.setgoodbye = text; saveSet(); reply("Setgoodbye save ho gaya"); break;
        case "anticallmsg": if (!isOwner) return reply("Sirf owner!"); set.anticallmsg = text; saveSet(); reply("Anticall message save"); break;
        case "editpath": case "delpath": if (!isOwner) return reply("Sirf owner!"); set[command] = text; saveSet(); reply(command + ": " + text); break;
        case "prefix": if (!isOwner || !text) return reply("Misal: .prefix !"); set.prefix = text[0]; saveSet(); reply("Prefix: " + set.prefix); break;
        case "botname": if (!isOwner) return reply("Sirf owner!"); set.botname = text; saveSet(); reply("Botname: " + text); break;
        case "ownername": if (!isOwner) return reply("Sirf owner!"); set.ownername = text; saveSet(); reply("Ownername: " + text); break;
        case "ownernumber": if (!isOwner) return reply("Sirf owner!"); set.ownernumber = text.replace(/\D/g,""); saveSet(); reply("Ownernumber save"); break;
        case "description": if (!isOwner) return reply("Sirf owner!"); set.description = text; saveSet(); reply("Description save"); break;
        case "stickername": if (!isOwner) return reply("Sirf owner!"); set.stickername = text; saveSet(); reply("Stickername: " + text); break;
        case "reactemojis": if (!isOwner) return reply("Sirf owner!"); set.reactemojis = text.split(","); saveSet(); reply("React emojis save"); break;
        case "owneremojis": if (!isOwner) return reply("Sirf owner!"); set.owneremojis = text.split(","); saveSet(); reply("Owner emojis save"); break;
        case "banlist": reply("Ban list:\n" + (db.ban.map(x=>"@"+x.split("@")[0]).join("\n") || "Khali hai")); break;
        case "listsudo": reply("Sudo list:\n" + (db.sudo.map(x=>"@"+x.split("@")[0]).join("\n") || "Khali hai")); break;
        case "botdp": {
          if (!isOwner) return reply("Sirf owner!");
          let buf;
          if (text.startsWith("http")) buf = Buffer.from((await axios.get(text, {responseType:"arraybuffer"})).data);
          else if (quoted?.imageMessage) buf = await downloadMediaMessage({key:m.key, message:quoted}, "buffer", {});
          else return reply("Photo par reply karke .botdp likho ya link do");
          await sock.updateProfilePicture(sock.user.id, buf); reply("Bot DP lag gayi"); break; }
        default: reply("Ye command abhi nahi hai. .menu likho");
      }
    } catch (e) { console.log(e); reply("Error aa gaya, Termux mein dekho"); }
  });
}
startBot();