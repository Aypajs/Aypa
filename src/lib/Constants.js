"use strict";

// CLIENT
module.exports.ActivityTypes = {
    GAME: 0,
    STREAMING: 1,
    LISTENING: 2,
    WATCHING: 3,
    CUSTOM: 4,
    COMPETING: 5
};

module.exports.ApplicationCommandTypes = {
    CHAT_INPUT: 1,
    USER: 2,
    MESSAGE: 3,
};

module.exports.ApplicationCommandOptionTypes = {
    SUB_COMMAND: 1,
    SUB_COMMAND_GROUP: 2,
    STRING: 3,
    INTEGER: 4,	// Any integer between - 2 ^ 53 and 2 ^ 53
    BOOLEAN: 5,
    USER: 6,
    CHANNEL: 7,	// Includes all channel types + categories
    ROLE: 8,
    MENTIONABLE: 9,	// Includes users and roles
    NUMBER: 10,	// Any double between - 2 ^ 53 and 2 ^ 53
    ATTACHMENT: 11,	//attachment object;
};

module.exports.ApplicationCommandPermissionType = {
    ROLE: 1,
    USER: 2,
    CHANNEL: 3,
};

const Intents = {
    guilds: 1 << 0,
    guildMembers: 1 << 1,
    guildBans: 1 << 2,
    guildEmojisAndStickers: 1 << 3, guildEmojis: 1 << 3, // [DEPRECATED]
    guildIntegrations: 1 << 4,
    guildWebhooks: 1 << 5,
    guildInvites: 1 << 6,
    guildVoiceStates: 1 << 7,
    guildPresences: 1 << 8,
    guildMessages: 1 << 9,
    guildMessageReactions: 1 << 10,
    guildMessageTyping: 1 << 11,
    directMessages: 1 << 12,
    directMessageReactions: 1 << 13,
    directMessageTyping: 1 << 14,

    guildScheduledEvents: 1 << 16
};

Intents.allNonPrivileged = Intents.guilds
    | Intents.guildBans
    | Intents.guildEmojisAndStickers
    | Intents.guildIntegrations
    | Intents.guildWebhooks
    | Intents.guildInvites
    | Intents.guildVoiceStates
    | Intents.guildMessages
    | Intents.guildMessageReactions
    | Intents.guildMessageTyping
    | Intents.directMessages
    | Intents.directMessageReactions
    | Intents.directMessageTyping
    | Intents.guildScheduledEvents;

Intents.allPrivileged = Intents.guildMembers | Intents.guildPresences;
Intents.all = Intents.allNonPrivileged | Intents.allPrivileged;
module.exports.Intents = Intents;

module.exports.ButtonStyles = {
    PRIMARY: 1,
    SECONDARY: 2,
    SUCCESS: 3,
    DANGER: 4,
    LINK: 5
};

module.exports.ComponentTypes = {
    ACTION_ROW: 1,
    BUTTON: 2,
    SELECT_MENU: 3
};

// USER

module.exports.UserFlags = {
    NONE: 0,
    DISCORD_STAFF: 1 << 0, //	Discord Employee
    PARTNER: 1 << 1,	//Partnered Server Owner
    HYPESQUAD: 1 << 2,	//	HypeSquad Events Member
    BUG_HUNTER_LEVEL_1: 1 << 3,	// Bug Hunter Level 1
    HYPESQUAD_BRAVERY: 1 << 6, //	House Bravery Member
    HYPESQUAD_BRILLIANCE: 1 << 7,	//	House Brilliance Member
    HYPESQUAD_BALANCE: 1 << 8,	//	House Balance Member
    PREMIUM_EARLY_SUPPORTER: 1 << 9,	// Early Nitro Supporter
    TEAM_PSEUDO_USER: 1 << 10,	//	User is a team
    BUG_HUNTER_LEVEL_2: 1 << 14,	//	Bug Hunter Level 2
    VERIFIED_BOT: 1 << 16,		//Verified Bot
    VERIFIED_DEVELOPER: 1 << 17, // Early Verified Bot Developer
    CERTIFIED_MODERATOR: 1 << 18, // Moderator Programs Alumni
    BOT_HTTP_INTERACTIONS: 1 << 19, // Bot uses only HTTP interactions and is shown in the online member list
    ACTIVE_DEVELOPER: 1 << 22, // User is an Active Developer
};

module.exports.VisibilityTypes = {
    NONE: 0,
    EVERYONE: 1
};


// GUILD

module.exports.MFALevels = {
    NONE: 0, //	guild has no MFA/ 2FA requirement for moderation actions
    ELEVATED: 1, //	guild has a 2FA requirement for moderation actions
};

module.exports.ExplicitContentFilterLevels = {
    DISABLED: 0, //	media content will not be scanned
    MEMBERS_WITHOUT_ROLES: 1, //	media content sent by members without roles will be scanned
    ALL_MEMBERS: 2, //	media content sent by all members will be scanned
};

module.exports.DefaultMessageNotificationLevels = {
    ALL_MESSAGES: 0, //	members will receive notifications for all messages by default
    ONLY_MENTIONS: 1, //	members will receive notifications only for messages that @mention them by default
};

module.exports.GuildNSFWLevels = {
    DEFAULT: 0,
    EXPLICIT: 1,
    SAFE: 2,
    AGE_RESTRICTED: 3,
};

module.exports.PremiumTiers = {
    NONE: 0, //	guild has not unlocked any Server Boost perks
    TIER_1: 1, //	guild has unlocked Server Boost level 1 perks
    TIER_2: 2, //	guild has unlocked Server Boost level 2 perks
    TIER_3: 3, //	guild has unlocked Server Boost level 3 perks
};

module.exports.SystemChannelFlags = {
    SUPPRESS_JOIN_NOTIFICATIONS: 1 << 0, //	Suppress member join notifications
    SUPPRESS_PREMIUM_SUBSCRIPTIONS: 1 << 1, //	Suppress server boost notifications
    SUPPRESS_GUILD_REMINDER_NOTIFICATIONS: 1 << 2, //	Suppress server setup tips
    SUPPRESS_JOIN_NOTIFICATION_REPLIES: 1 << 3, //	Hide member join sticker reply buttons

    SUPPRESS_ROLE_SUBSCRIPTION_PURCHASE_NOTIFICATIONS: 1 << 4, //	Suppress role subscription purchase and renewal notifications
    SUPPRESS_ROLE_SUBSCRIPTION_PURCHASE_NOTIFICATION_REPLIES: 1 << 5, //	Hide role subscription sticker reply buttons
};

module.exports.GuildFeatures = [
    "ANIMATED_BANNER", //	guild has access to set an animated guild banner image
    "ANIMATED_ICON", //	guild has access to set an animated guild icon
    "APPLICATION_COMMAND_PERMISSIONS_V2", //	guild is using the old permissions configuration behavior
    "AUTO_MODERATION",	//guild has set up auto moderation rules
    "BANNER", //	guild has access to set a guild banner image
    "COMMUNITY", //	guild can enable welcome screen, Membership Screening, stage channels and discovery, and receives community updates
    "CREATOR_MONETIZABLE_PROVISIONAL", //	guild has enabled monetization
    "CREATOR_STORE_PAGE", //	guild has enabled the role subscription promo page
    "DEVELOPER_SUPPORT_SERVER", //	guild has been set as a support server on the App Directory
    "DISCOVERABLE", //	guild is able to be discovered in the directory
    "FEATURABLE", //	guild is able to be featured in the directory
    "INVITES_DISABLED", //	guild has paused invites, preventing new users from joining
    "INVITE_SPLASH", //	guild has access to set an invite splash background
    "MEMBER_VERIFICATION_GATE_ENABLED", //	guild has enabled Membership Screening
    "MORE_STICKERS", //	guild has increased custom sticker slots
    "NEWS", //	guild has access to create announcement channels
    "PARTNERED", //	guild is partnered
    "PREVIEW_ENABLED", //	guild can be previewed before joining via Membership Screening or the directory
    "ROLE_ICONS", //	guild is able to set role icons
    "ROLE_SUBSCRIPTIONS_AVAILABLE_FOR_PURCHASE", //	guild has role subscriptions that can be purchased
    "ROLE_SUBSCRIPTIONS_ENABLED", //	guild has enabled role subscriptions
    "TICKETED_EVENTS_ENABLED", //	guild has enabled ticketed events
    "VANITY_URL", //	guild has access to set a vanity URL
    "VERIFIED", //	guild is verified
    "VIP_REGIONS", //	guild has access to set 384kbps bitrate in voice(previously VIP voice servers)
    "WELCOME_SCREEN_ENABLED", //	guild has enabled the welcome screen
];


module.exports.AuditLogEvents = {
    GUILD_UPDATE: 1, // Server settings were updated

    CHANNEL_CREATE: 10, // Channel was created
    CHANNEL_UPDATE: 11, // Channel settings were updated
    CHANNEL_DELETE: 12, // Channel was deleted
    CHANNEL_OVERWRITE_CREATE: 13, // Permission overwrite was added to a channel
    CHANNEL_OVERWRITE_UPDATE: 14, // Permission overwrite was updated for a channel
    CHANNEL_OVERWRITE_DELETE: 15, // Permission overwrite was deleted from a channel

    MEMBER_KICK: 20, // Member was removed from server
    MEMBER_PRUNE: 21, // Members were pruned from server
    MEMBER_BAN_ADD: 22, // Member was banned from server
    MEMBER_BAN_REMOVE: 23, // Server ban was lifted for a member
    MEMBER_UPDATE: 24, // Member was updated in server
    MEMBER_ROLE_UPDATE: 25, // Member was added or removed from a role
    MEMBER_MOVE: 26, // Member was moved to a different voice channel
    MEMBER_DISCONNECT: 27, // Member was disconnected from a voice channel
    BOT_ADD: 28, // Bot user was added to server

    ROLE_CREATE: 30, // Role was created
    ROLE_UPDATE: 31, // Role was edited
    ROLE_DELETE: 32, // Role was deleted

    INVITE_CREATE: 40, // Server invite was created
    INVITE_UPDATE: 41, // Server invite was updated
    INVITE_DELETE: 42, // Server invite was deleted

    WEBHOOK_CREATE: 50, //	Webhook was created
    WEBHOOK_UPDATE: 51, //	Webhook properties or channel were updated
    WEBHOOK_DELETE: 52, //	Webhook was deleted

    EMOJI_CREATE: 60, // Emoji was created	Emoji
    EMOJI_UPDATE: 61, // Emoji name was updated	Emoji
    EMOJI_DELETE: 62, // Emoji was deleted	Emoji

    MESSAGE_DELETE: 72, //	Single message was deleted	
    MESSAGE_BULK_DELETE: 73, //	Multiple messages were deleted	
    MESSAGE_PIN: 74, //	Message was pinned to a channel	
    MESSAGE_UNPIN: 75, //	Message was unpinned from a channel

    INTEGRATION_CREATE: 80, //	App was added to server
    INTEGRATION_UPDATE: 81, //	App was updated(as an example, its scopes were updated)
    INTEGRATION_DELETE: 82, //	App was removed from server

    STAGE_INSTANCE_CREATE: 83, //	Stage instance was created(stage channel becomes live)
    STAGE_INSTANCE_UPDATE: 84, //	Stage instance details were updated
    STAGE_INSTANCE_DELETE: 85, //	Stage instance was deleted(stage channel no longer live)

    STICKER_CREATE: 90, // Sticker was created
    STICKER_UPDATE: 91, // Sticker details were updated
    STICKER_DELETE: 92, // Sticker was deleted

    GUILD_SCHEDULED_EVENT_CREATE: 100, //	Event was created
    GUILD_SCHEDULED_EVENT_UPDATE: 101, //	Event was updated
    GUILD_SCHEDULED_EVENT_DELETE: 102, //	Event was cancelled

    THREAD_CREATE: 110, //	Thread was created in a channel
    THREAD_UPDATE: 111, //	Thread was updated
    THREAD_DELETE: 112, //	Thread was deleted

    APPLICATION_COMMAND_PERMISSION_UPDATE: 121, // Permissions were updated for a command

    AUTO_MODERATION_RULE_CREATE: 140, // Auto Moderation rule was created
    AUTO_MODERATION_RULE_UPDATE: 141, // Auto Moderation rule was updated
    AUTO_MODERATION_RULE_DELETE: 142, // Auto Moderation rule was deleted
    AUTO_MODERATION_BLOCK_MESSAGE: 143, // Message was blocked by Auto Moderation
    AUTO_MODERATION_FLAG_TO_CHANNEL: 144, // Message was flagged by Auto Moderation	
    AUTO_MODERATION_USER_COMMUNICATION_DISABLED: 145, // Member was timed out by Auto Moderation
};
