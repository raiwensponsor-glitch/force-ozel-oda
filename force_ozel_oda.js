// force_ozel_oda.js (ESM)
import 'dotenv/config';
import {
  Client,
  GatewayIntentBits,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ChannelType,
  PermissionsBitField,
  SlashCommandBuilder
} from 'discord.js';

const TOKEN = process.env.DISCORD_TOKEN;
const GUILD_ID = process.env.GUILD_ID;
const CATEGORY_ID = process.env.CATEGORY_ID;
const BANNER_URL = process.env.BANNER_URL || null;

if (!TOKEN || !GUILD_ID || !CATEGORY_ID) {
  console.error("Lütfen .env içine DISCORD_TOKEN, GUILD_ID ve CATEGORY_ID girin.");
  process.exit(1);
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates, GatewayIntentBits.GuildMembers]
});

// Mappings
const userToChannel = new Map();
const channelToOwner = new Map();
const channelBans = new Map();

client.once('ready', async () => {
  console.log(`✅ ${client.user.tag} giriş yaptı.`);

  // Durum ayarları
  client.user.setPresence({
    activities: [{ name: 'Kişisel verileriniz Force tarafından korunuyor', type: 0 }],
    status: 'dnd'
  });

  // Slash komut yükleme
  const data = [
    new SlashCommandBuilder().setName('panel').setDescription('Özel oda yönetim panelini gönderir')
  ].map(c => c.toJSON());

  try {
    const guild = await client.guilds.fetch(GUILD_ID);
    await guild.commands.set(data);
    console.log('✅ Slash komutu yüklendi: /panel');
  } catch (e) {
    console.error('Komut yüklemede hata:', e);
  }
});

function makePanelEmbed() {
  const embed = new EmbedBuilder()
    .setColor('#0f172a')
    .setTitle('🎯 Force Özel Oda Sistemi')
    .setDescription(
`**Özellikler**
- Her kullanıcı **1 özel oda** açabilir.
- Oda sahibi yalnızca kendi odasını yönetir.
- Oda boş kaldığında otomatik silinir.

**Oda yönetim panelindeki işlemler:**
🔒 Kilitle, 🔓 Aç, ⛔ Sesten ban, ✅ Ban kaldır, 🙈 Gizle, 👀 Göster, 🔇 Sustur, 🔊 Susturmayı aç, ✏️ İsim değiştir, 🔢 Limit değiştir`
    );

  if (BANNER_URL) embed.setImage(BANNER_URL);
  embed.setFooter({ text: 'Force Özel Oda Sistemi' });
  return embed;
}

function makePanelRows() {
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('create').setLabel('Oda Aç').setStyle(ButtonStyle.Success).setEmoji('➕'),
    new ButtonBuilder().setCustomId('lock').setLabel('Kilitle').setStyle(ButtonStyle.Danger).setEmoji('🔒'),
    new ButtonBuilder().setCustomId('unlock').setLabel('Aç').setStyle(ButtonStyle.Success).setEmoji('🔓'),
    new ButtonBuilder().setCustomId('ban').setLabel('Sesten Ban').setStyle(ButtonStyle.Danger).setEmoji('⛔'),
    new ButtonBuilder().setCustomId('unban').setLabel('Ban Kaldır').setStyle(ButtonStyle.Success).setEmoji('✅')
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('hide').setLabel('Gizle').setStyle(ButtonStyle.Danger).setEmoji('🙈'),
    new ButtonBuilder().setCustomId('show').setLabel('Göster').setStyle(ButtonStyle.Success).setEmoji('👀'),
    new ButtonBuilder().setCustomId('mute').setLabel('Sustur').setStyle(ButtonStyle.Danger).setEmoji('🔇'),
    new ButtonBuilder().setCustomId('unmute').setLabel('Susturmayı Kaldır').setStyle(ButtonStyle.Success).setEmoji('🔊'),
    new ButtonBuilder().setCustomId('rename').setLabel('İsim Değiştir').setStyle(ButtonStyle.Primary).setEmoji('✏️')
  );
  const row3 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('limit').setLabel('Limit Değiştir').setStyle(ButtonStyle.Secondary).setEmoji('🔢'),
    new ButtonBuilder().setCustomId('closepanel').setLabel('Panel Kapat').setStyle(ButtonStyle.Secondary)
  );

  return [row1, row2, row3];
}

function isOwner(userId, channelId) {
  return channelToOwner.get(channelId) === userId;
}

function parseUserId(input) {
  if (!input) return null;
  const id = input.replace(/[<@!>]/g, '');
  return /^\d+$/.test(id) ? id : null;
}

client.on('interactionCreate', async (interaction) => {
  try {
    if (interaction.isChatInputCommand() && interaction.commandName === 'panel') {
      await interaction.reply({ embeds: [makePanelEmbed()], components: makePanelRows() });
      return;
    }

    if (interaction.isButton()) {
      const userId = interaction.user.id;

      if (interaction.customId === 'create') {
        if (userToChannel.has(userId)) {
          const existing = interaction.guild.channels.cache.get(userToChannel.get(userId));
          return interaction.reply({ content: `❌ Zaten aktif bir odan var: ${existing ? existing.name : userToChannel.get(userId)}`, flags: 64 });
        }

        const channel = await interaction.guild.channels.create({
          name: `${interaction.user.username} Oda`,
          type: ChannelType.GuildVoice,
          parent: CATEGORY_ID,
          permissionOverwrites: [
            { id: interaction.guild.roles.everyone.id, allow: [PermissionsBitField.Flags.Connect, PermissionsBitField.Flags.ViewChannel] },
            { id: userId, allow: [PermissionsBitField.Flags.Connect, PermissionsBitField.Flags.ManageChannels, PermissionsBitField.Flags.MuteMembers, PermissionsBitField.Flags.MoveMembers] }
          ]
        });

        userToChannel.set(userId, channel.id);
        channelToOwner.set(channel.id, userId);
        channelBans.set(channel.id, new Set());

        try {
          if (interaction.member.voice.channel) {
            await interaction.member.voice.setChannel(channel);
          }
        } catch {}

        await interaction.reply({ content: `✅ Odan oluşturuldu: ${channel}`, flags: 64 });
        return;
      }

      const ownerChannelId = userToChannel.get(interaction.user.id);
      if (!ownerChannelId) return interaction.reply({ content: '❌ Önce bir oda oluşturmalısın.', flags: 64 });

      const channel = interaction.guild.channels.cache.get(ownerChannelId);
      if (!channel) {
        userToChannel.delete(interaction.user.id);
        channelToOwner.delete(ownerChannelId);
        channelBans.delete(ownerChannelId);
        return interaction.reply({ content: '❌ Odan bulunamadı (silinmiş olabilir).', flags: 64 });
      }

      if (!isOwner(interaction.user.id, channel.id)) {
        return interaction.reply({ content: '❌ Bu işlemi yalnızca oda sahibi yapabilir.', flags: 64 });
      }

      switch (interaction.customId) {
        case 'lock':
          await channel.permissionOverwrites.edit(interaction.guild.roles.everyone.id, { Connect: false });
          return interaction.reply({ content: '🔒 Oda kilitlendi.', flags: 64 });

        case 'unlock':
          await channel.permissionOverwrites.edit(interaction.guild.roles.everyone.id, { Connect: true });
          return interaction.reply({ content: '🔓 Oda açıldı.', flags: 64 });

        case 'hide':
          await channel.permissionOverwrites.edit(interaction.guild.roles.everyone.id, { ViewChannel: false });
          return interaction.reply({ content: '🙈 Oda gizlendi.', flags: 64 });

        case 'show':
          await channel.permissionOverwrites.edit(interaction.guild.roles.everyone.id, { ViewChannel: true });
          return interaction.reply({ content: '👀 Oda görünür yapıldı.', flags: 64 });

        case 'mute':
          await channel.permissionOverwrites.edit(interaction.guild.roles.everyone.id, { Speak: false });
          return interaction.reply({ content: '🔇 Oda susturuldu (genel).', flags: 64 });

        case 'unmute':
          await channel.permissionOverwrites.edit(interaction.guild.roles.everyone.id, { Speak: true });
          return interaction.reply({ content: '🔊 Susturma kaldırıldı.', flags: 64 });

        case 'rename': {
          const modal = new ModalBuilder().setCustomId('modal_rename').setTitle('Oda İsmini Değiştir');
          const input = new TextInputBuilder().setCustomId('newName').setLabel('Yeni oda adı').setStyle(TextInputStyle.Short).setRequired(true);
          modal.addComponents(new ActionRowBuilder().addComponents(input));
          await interaction.showModal(modal);
          return;
        }

        case 'limit': {
          const modal = new ModalBuilder().setCustomId('modal_limit').setTitle('Oda Limitini Değiştir');
          const input = new TextInputBuilder().setCustomId('newLimit').setLabel('Yeni limit (0 = sınırsız)').setStyle(TextInputStyle.Short).setRequired(true);
          modal.addComponents(new ActionRowBuilder().addComponents(input));
          await interaction.showModal(modal);
          return;
        }

        case 'ban': {
          const modal = new ModalBuilder().setCustomId('modal_ban').setTitle('Sesten Ban - Kullanıcı ID veya Mention');
          const input = new TextInputBuilder().setCustomId('target').setLabel('Kullanıcı ID veya Mention').setStyle(TextInputStyle.Short).setRequired(true);
          modal.addComponents(new ActionRowBuilder().addComponents(input));
          await interaction.showModal(modal);
          return;
        }

        case 'unban': {
          const modal = new ModalBuilder().setCustomId('modal_unban').setTitle('Ban Kaldır - Kullanıcı ID veya Mention');
          const input = new TextInputBuilder().setCustomId('target').setLabel('Kullanıcı ID veya Mention').setStyle(TextInputStyle.Short).setRequired(true);
          modal.addComponents(new ActionRowBuilder().addComponents(input));
          await interaction.showModal(modal);
          return;
        }

        case 'closepanel':
          return interaction.reply({ content: 'Panel kapatıldı.', flags: 64 });
      }
    }

    if (interaction.isModalSubmit()) {
      const custom = interaction.customId;
      const userId = interaction.user.id;
      const ownerChannelId = userToChannel.get(userId);
      const channel = ownerChannelId ? interaction.guild.channels.cache.get(ownerChannelId) : null;

      if (custom === 'modal_rename') {
        if (!channel) return interaction.reply({ content: 'Oda bulunamadı.', flags: 64 });
        const newName = interaction.fields.getTextInputValue('newName').slice(0, 100);
        await channel.setName(newName).catch(() => {});
        return interaction.reply({ content: `✏️ Oda adı **${newName}** olarak değiştirildi.`, flags: 64 });
      }

      if (custom === 'modal_limit') {
        if (!channel) return interaction.reply({ content: 'Oda bulunamadı.', flags: 64 });
        const raw = interaction.fields.getTextInputValue('newLimit');
        const num = parseInt(raw, 10);
        if (isNaN(num) || num < 0 || num > 99) return interaction.reply({ content: 'Geçersiz limit (0-99).', flags: 64 });
        await channel.setUserLimit(num === 0 ? 0 : num).catch(() => {});
        return interaction.reply({ content: `🔢 Oda limiti **${num}** olarak ayarlandı.`, flags: 64 });
      }

      if (custom === 'modal_ban') {
        if (!channel) return interaction.reply({ content: 'Oda bulunamadı.', flags: 64 });
        const raw = interaction.fields.getTextInputValue('target');
        const targetId = parseUserId(raw) || raw;
        const member = interaction.guild.members.cache.get(targetId);
        if (!member) return interaction.reply({ content: 'Kullanıcı bulunamadı.', flags: 64 });
        channelBans.get(channel.id).add(member.id);
        await channel.permissionOverwrites.edit(member.id, { Connect: false }).catch(() => {});
        if (member.voice && member.voice.channelId === channel.id) {
          try { await member.voice.disconnect(); } catch {}
        }
        return interaction.reply({ content: `⛔ <@${member.id}> sesten banlandı.`, flags: 64 });
      }

      if (custom === 'modal_unban') {
        if (!channel) return interaction.reply({ content: 'Oda bulunamadı.', flags: 64 });
        const raw = interaction.fields.getTextInputValue('target');
        const targetId = parseUserId(raw) || raw;
        const member = interaction.guild.members.cache.get(targetId);
        const bans = channelBans.get(channel.id);
        if (bans && member) bans.delete(member.id);
        await channel.permissionOverwrites.delete(targetId).catch(() => {});
        return interaction.reply({ content: `✅ Ban kaldırıldı (ID: ${targetId}).`, flags: 64 });
      }
    }
  } catch (err) {
    console.error('Interaction hata:', err);
    try {
      if (!interaction.replied) await interaction.reply({ content: '⚠ Bir hata oluştu.', flags: 64 });
    } catch {}
  }
});

client.on('voiceStateUpdate', async (oldState, newState) => {
  try {
    if (newState.channelId && channelBans.has(newState.channelId)) {
      const bans = channelBans.get(newState.channelId);
      if (bans && bans.has(newState.id)) {
        try { await newState.disconnect(); } catch {}
      }
    }
    if (oldState.channelId && channelToOwner.has(oldState.channelId)) {
      const ch = oldState.guild.channels.cache.get(oldState.channelId);
      if (ch && ch.members.size === 0) {
        const ownerId = channelToOwner.get(oldState.channelId);
        await ch.delete().catch(() => {});
        channelToOwner.delete(oldState.channelId);
        userToChannel.delete(ownerId);
        channelBans.delete(oldState.channelId);
      }
    }
  } catch (e) {
    console.error('voiceStateUpdate hata:', e);
  }
});

client.login(TOKEN);
