/**
 * The library itself: `import { Client } from "aypa"`.
 *
 * @module aypa
 */
export type { CacheOptions, CachePart, MemberCacheOptions } from "./cache.js";
export type { CacheStore } from "./cache-store.js";
export { Client, type ClientOptions, type EditProfileOptions } from "./client.js";
export type {
  AddedReaction,
  ClearedReactions,
  ClientEvents,
  DeletedMessage,
  DeletedRole,
  GuildUser,
  PinsChange,
  PollVote,
  Reaction,
  RemovedGuild,
  RemovedMember,
  ScheduledEventUser,
  ThreadMembersChange,
  Typing,
  UnavailableGuild,
  VoiceEffect,
  VoiceStartChange,
  WaitableEvent,
} from "./client/events.js";
export type { ClickHandler, CollectHandler, CollectingOptions, CollectOptions, CommandRun, ErrorReply, InteractionHandler, Prefix } from "./client/handlers.js";
export { command, component, event, type EventOptions, form, type Setup, task } from "./commands/folder.js";
export { languages, type LanguageSource, type LanguageTexts, type OwnTextName, type PluralText, type Texts, type Translated } from "./languages.js";
export type { ReloadResult } from "./commands/loader.js";
export type { Duration, Schedule, Weekday } from "./tasks/schedule.js";
export type { TaskInfo, TaskOptions } from "./tasks/scheduler.js";
export type { Plugin } from "./plugin.js";
export type { AskProcessesOptions, Processes } from "./processes/processes.js";
export type {
  AttachmentOption,
  Autocomplete,
  ChannelOption,
  CommandOption,
  NumberOption,
  OptionValues,
  OtherOption,
  StringOption,
} from "./commands/options.js";
export type { CommandCheck, CommandGroup, CommandInfo, Cooldown, Locale, MessageCommand, SlashCommand, Translations, UserCommand } from "./commands/registry.js";
export { button, type ButtonOptions } from "./components/button.js";
export {
  collapsible,
  container,
  file,
  gallery,
  section,
  separator,
  text,
  thumbnail,
  type CollapsibleItem,
  type ContainerOptions,
  type GalleryItem,
  type MediaOptions,
  type SeparatorOptions,
  type ThumbnailOptions,
} from "./components/layout.js";
export type {
  FormCheckboxesField,
  FormCheckboxField,
  FormChoice,
  FormColorField,
  FormField,
  FormFields,
  FormFileField,
  FormMenuField,
  FormOptions,
  FormRadioField,
} from "./components/form.js";
export { overflow, type OverflowGroup, type OverflowItem } from "./components/overflow.js";
export { row } from "./components/row.js";
export { select, type SelectOption, type SelectOptions } from "./components/select.js";
export { AypaError, CooldownError, DiscordAPIError, GatewayError, RateLimitError, UserError } from "./errors.js";
export type { DisconnectInfo } from "./gateway/gateway.js";
export {
  bold,
  code,
  codeBlock,
  escapeText,
  type ImageOptions,
  imageURL,
  italic,
  link,
  quote,
  spoiler,
  strikethrough,
  time,
  type TimeStyle,
  underline,
} from "./format.js";
export { Intents, type IntentName } from "./gateway/intents.js";
export type { GatewayPayload, GatewayRequests } from "./gateway/payload.js";
export type { Connection, GuildShard, ShardOptions } from "./gateway/shards.js";
export type { StatusOptions } from "./gateway/status.js";
export {
  AutocompleteInteraction,
  CommandInteraction,
  TypedInteraction,
  ComponentInteraction,
  FormInteraction,
  type AskOptions,
  type Choice,
  type ClickCollectOptions,
  type ClickOptions,
  type ConfirmOptions,
  type EditOptions,
  type Interaction,
  type OptionValue,
  type PagesOptions,
  type ReplyOptions,
  type SubmittedForm,
} from "./interactions/index.js";
export type { AppInstall, RawAppEvent } from "./interactions/app-events.js";
export type { FileDetails, FileUpload, LocalFile, Method, RequestOptions, Rest, RestOptions } from "./rest/rest.js";
export {
  AuditLogActions,
  AuditLogEntry,
  type AuditLogAction,
  type FetchAuditLogOptions,
} from "./structures/audit-log.js";
export {
  AutoModRule,
  type AutoModAction,
  type AutoModPreset,
  type AutoModRuleOptions,
  type AutoModTrigger,
  type EditAutoModRuleOptions,
} from "./structures/auto-mod.js";
export {
  Channel,
  type AutoArchive,
  type CloneChannelOptions,
  type CreateChannelOptions,
  type CreateThreadOptions,
  type DeletedThread,
  type EditChannelOptions,
  type FetchArchivedThreadsOptions,
  type ForumTag,
  type ForumTagOptions,
  type MessagesCollectOptions,
  type MessageWaitOptions,
  type PermissionOverwrite,
  type PurgeOptions,
  type SetPermissionsOptions,
  type ThreadOptions,
  type VoiceStatusChange,
} from "./structures/channel.js";
export type { App, EditAppOptions, InstallSettings, InviteLinkOptions, RunningActivity } from "./structures/app.js";
export { AppEmoji, Emoji, type EditEmojiOptions, type EmojiChange, type EmojiOptions } from "./structures/emoji.js";
export {
  Guild,
  type EditBotProfileOptions,
  type EditGuildOptions,
  type InactiveMemberOptions,
  type PauseOptions,
  type GuildNotifications,
  type MediaFilter,
  type RawGuildInfo,
  type SystemMessages,
  type VerificationLevel,
  type VoiceInfo,
} from "./structures/guild.js";
export type { GuildPreview, VoiceRegion, Widget, WidgetSettings } from "./structures/guild-preview.js";
export type { CommandPermissionsChange, DeletedIntegration, Integration } from "./structures/integration.js";
export { JoinRequest, type FetchJoinRequestsOptions, type JoinRequestStatus } from "./structures/join-request.js";
export { Invite, type DeletedInvite, type InviteOptions, type VanityInvite } from "./structures/invite.js";
export type { LinkedRoleField, LinkedRoleOptions } from "./structures/linked-role.js";
export type { ChannelType } from "./structures/channel-type.js";
export { type MediaWarning, mediaWarnings } from "./structures/media.js";
export { Member, type BanOptions, type EditMemberOptions, type TimeoutOptions } from "./structures/member.js";
export {
  Message,
  type AllowedMentions,
  type ChannelMessageOptions,
  type FetchMessagesOptions,
  type Mentions,
  type MessageClickOptions,
  type MessageCollectOptions,
  type MessageOptions,
  type MessageTheme,
  type MessageType,
  type ReactionCount,
  type ReactionCollectOptions,
  type ReactionWaitOptions,
} from "./structures/message.js";
export { Permissions, type PermissionInput, type PermissionName } from "./structures/permissions.js";
export type { Poll, PollAnswer, PollOptions } from "./structures/poll.js";
export { type Activity, type ActivityImage, type OnlineStatus, Presence } from "./structures/presence.js";
export { Role, type RoleOptions } from "./structures/role.js";
export {
  EventDate,
  ScheduledEvent,
  type ChangeDateOptions,
  type EditScheduledEventOptions,
  type ScheduledEventOptions,
} from "./structures/scheduled-event.js";
export type { EventRepeat } from "./structures/repeat.js";
export type { SearchMessagesOptions, SearchThreadsOptions } from "./structures/search.js";
export {
  Product,
  Purchase,
  Subscription,
  type FetchPurchasesOptions,
  type ProductType,
  type TestPurchaseOptions,
} from "./structures/shop.js";
export { type DeletedSound, type EditSoundOptions, Sound, type SoundOptions } from "./structures/sound.js";
export { Stage, type StageOptions } from "./structures/stage.js";
export { type EditStickerOptions, type MessageSticker, type PackSticker, Sticker, type StickerChange, type StickerOptions, type StickerPack } from "./structures/sticker.js";
export type {
  EditOnboardingOptions,
  EditWelcomeScreenOptions,
  Onboarding,
  OnboardingAnswer,
  OnboardingQuestion,
  WelcomeChannel,
  WelcomeScreen,
} from "./structures/welcome.js";
export { Template, type TemplateOptions } from "./structures/template.js";
export { type Nameplate, type ServerTag, User, type UserBadge } from "./structures/user.js";
export type { VoiceMessage } from "./structures/voice-message.js";
export { VoiceState, type VoiceChange } from "./structures/voice.js";
export {
  Webhook,
  WebhookMessage,
  type CreateWebhookOptions,
  type EditWebhookOptions,
  type WebhookMessageOptions,
  type WebhookOptions,
} from "./structures/webhook.js";
export type * from "./types/index.js";
export type { WaitOptions } from "./waiters.js";
