// Compares Aypa's own types with discord-api-types. Type checks only.
import type * as A from "discord-api-types/v10";
import type * as R from "../../dist/index.js";
/** Everything Discord sends as From has to fit To. */
type Fits<From extends To, To> = From;
export type Received = [
  Fits<A.APIUser, R.RawUser>,
  Fits<A.APIRole, R.RawRole>,
  Fits<A.APIEmoji, R.RawEmoji>,
  Fits<A.APISticker, R.RawSticker>,
  Fits<A.APIEmbed, R.RawEmbed>,
  Fits<A.APIAttachment, R.RawAttachment>,
  Fits<A.APIGuildMember, R.RawMember>,
  Fits<A.APIInteractionGuildMember, R.RawInteractionMember>,
  Fits<A.APIPoll, R.RawPoll>,
  Fits<A.APIReaction, R.RawReaction>,
  Fits<A.APIChannel, R.RawChannel>,
  Fits<A.APIGuild, R.RawGuild>,
  Fits<A.APIVoiceState, R.RawVoiceState>,
  Fits<A.APIGuildScheduledEvent, R.RawScheduledEvent>,
  Fits<A.APIStageInstance, R.RawStageInstance>,
  Fits<A.APIMessage, R.RawMessage>,
  Fits<A.APIInteractionDataResolved, R.RawResolved>,
  Fits<A.APIInteractionDataResolvedChannel, R.RawResolvedChannel>,
  Fits<A.APIApplicationCommandInteraction["data"], R.RawCommandData>,
  Fits<A.APIApplicationCommandAutocompleteInteraction["data"], R.RawCommandData>,
  Fits<A.APIMessageComponentInteraction["data"], R.RawComponentData>,
  Fits<A.APIModalSubmitInteraction["data"], R.RawModalData>,
  Fits<A.APIApplicationCommandInteraction, R.RawCommandInteraction>,
  Fits<A.APIMessageComponentInteraction, R.RawComponentInteraction>,
  Fits<A.APIApplicationCommandAutocompleteInteraction, R.RawAutocompleteInteraction>,
  Fits<A.APIModalSubmitInteraction, R.RawModalInteraction>,
];
/** Everything Aypa sends has to be accepted by Discord. */
export type Sent = [
  Fits<R.RawEmbed, A.APIEmbed>,
  Fits<R.RawAllowedMentions["parse"], `${A.AllowedMentionsTypes}`[] | undefined>,
  Fits<R.RawTextInput, A.APITextInputComponent>,
  Fits<Omit<R.RawModal, "components">, Omit<A.APIModalInteractionResponseCallbackData, "components">>,
  Fits<Omit<R.RawModal["components"][number], "component">, Omit<A.APILabelComponent, "component">>,
  Fits<
    R.RawModal["components"][number]["component"]["type"],
    `${A.APIComponentInLabel["type"]}` extends `${infer N extends number}` ? N : never
  >,
  Fits<R.RawTextDisplay, A.APITextDisplayComponent>,
  Fits<R.RawSection["components"], A.APISectionComponent["components"]>,
  Fits<R.RawMediaGallery, A.APIMediaGalleryComponent>,
  Fits<R.RawFile, A.APIFileComponent>,
  Fits<R.RawSeparator, A.APISeparatorComponent>,
  Fits<R.RawThumbnail, A.APIThumbnailComponent>,
];
type AData<K> = Extract<A.GatewayDispatchPayload, { t: K }>["d"];
type Names = `${A.GatewayDispatchEvents}`;
type Same<X, Y> = [X] extends [Y] ? ([Y] extends [X] ? true : false) : false;
export const allEventsListed: Same<Names, keyof R.GatewayEvents> = true;
type ByName = { [P in A.GatewayDispatchPayload as `${P["t"]}`]: P["d"] };
/** Names of events whose data does not fit Aypa's type. Must be never. */
type Bad = {
  [K in keyof R.GatewayEvents]: R.GatewayEvents[K] extends R.UntypedEvent
    ? R.UntypedEvent extends R.GatewayEvents[K]
      ? never
      : K extends keyof ByName
        ? ByName[K] extends R.GatewayEvents[K]
          ? never
          : K
        : K
    : K extends keyof ByName
      ? ByName[K] extends R.GatewayEvents[K]
        ? never
        : K
      : K;
}[keyof R.GatewayEvents];
const bad: Exclude<Bad, "INTERACTION_CREATE">[] = [];
export const noBad: never[] = bad;
export type _ = AData<"READY">;
export const interactions: Exclude<
  ByName["INTERACTION_CREATE"],
  { type: 1 | A.InteractionType.Ping }
> extends R.RawInteraction
  ? true
  : false = true;
/** The keys Aypa sends must exist in Discord's request bodies. */
type Has<T, K extends (T extends unknown ? keyof T : never)> = K;
export type Bodies = [
  Has<A.RESTPutAPIGuildBanJSONBody, "delete_message_seconds">,
  Has<A.RESTPatchAPIGuildMemberJSONBody, "communication_disabled_until" | "nick">,
  Has<A.RESTPatchAPIGuildJSONBody, "name" | "description" | "system_channel_id">,
  Has<
    A.RESTPostAPIGuildChannelJSONBody,
    | "name"
    | "type"
    | "topic"
    | "parent_id"
    | "position"
    | "nsfw"
    | "rate_limit_per_user"
    | "user_limit"
    | "permission_overwrites"
  >,
  Has<
    A.RESTPatchAPIChannelJSONBody,
    | "name"
    | "topic"
    | "parent_id"
    | "position"
    | "nsfw"
    | "rate_limit_per_user"
    | "user_limit"
    | "permission_overwrites"
    | "archived"
    | "locked"
  >,
  Has<A.RESTPostAPIGuildRoleJSONBody, "name" | "color" | "permissions" | "hoist" | "mentionable">,
  Has<A.RESTPostAPIChannelThreadsJSONBody, "name" | "auto_archive_duration" | "rate_limit_per_user" | "type">,
  Has<
    A.RESTPostAPIGuildForumThreadsJSONBody,
    "name" | "auto_archive_duration" | "rate_limit_per_user" | "message" | "applied_tags"
  >,
  Has<A.RESTPostAPIChannelMessagesThreadsJSONBody, "name" | "auto_archive_duration" | "rate_limit_per_user">,
  Has<A.RESTPostAPIChannelMessagesBulkDeleteJSONBody, "messages">,
  Has<A.RESTPostAPICurrentUserCreateDMChannelJSONBody, "recipient_id">,
  Has<A.RESTGetAPIChannelMessagesQuery, "limit" | "before" | "after" | "around">,
  Has<A.RESTGetAPIGuildBansQuery, "limit" | "after">,
  Has<A.RESTGetAPIGuildQuery, "with_counts">,
];
export type V04 = [
  Fits<R.RawFileUpload, A.APIFileUploadComponent>,
  Has<A.GatewayPresenceUpdateData, "since" | "afk" | "status" | "activities">,
  Has<A.GatewayActivityUpdateData, "name" | "type" | "state" | "url">,
  Has<A.APIStringSelectComponent, "required">,
  Has<A.RESTAPIInteractionCallbackObject, "response_message_id">,
  Has<A.RESTPostAPIInteractionCallbackQuery, "with_response">,
];
export const statuses: Same<`${A.PresenceUpdateStatus}`, NonNullable<R.StatusOptions["status"]> | "offline"> = true;
export type V05 = [
  Fits<A.APIWebhook, R.RawWebhook>,
  Has<A.RESTPostAPIWebhookWithTokenJSONBody, "username" | "avatar_url" | "thread_name" | "applied_tags" | "flags">,
  Has<A.RESTPostAPIWebhookWithTokenQuery, "wait" | "thread_id" | "with_components">,
  Has<A.RESTPatchAPIWebhookWithTokenMessageQuery, "thread_id" | "with_components">,
  Has<A.RESTPatchAPIWebhookJSONBody, "name" | "avatar" | "channel_id">,
  Has<A.RESTPostAPIChannelWebhookJSONBody, "name" | "avatar">,
  Has<A.GatewayIdentifyData, "shard" | "presence">,
  Fits<A.APIGatewayBotInfo["session_start_limit"], { remaining: number; reset_after: number; max_concurrency: number }>,
];
export type V06 = [
  Fits<A.APIExtendedInvite, R.RawInvite>,
  Fits<A.APIInvite, R.RawInvite>,
  Fits<A.APIAuditLog, R.RawAuditLog>,
  Fits<A.APIMessageSnapshot, { message: R.RawForwardedMessage }>,
  Fits<R.RawPollBody["question"], A.RESTAPIPollCreate["question"]>,
  Has<A.RESTAPIPollCreate, "question" | "answers" | "duration" | "allow_multiselect">,
  Has<A.RESTPostAPIChannelMessageJSONBody, "sticker_ids" | "poll">,
  Has<A.RESTPatchAPIGuildMemberJSONBody, "channel_id" | "mute" | "deaf">,
  Has<A.RESTPostAPIChannelInviteJSONBody, "max_age" | "max_uses" | "temporary" | "unique">,
  Has<A.RESTPostAPIGuildEmojiJSONBody, "name" | "image" | "roles">,
  Has<
    A.RESTPostAPIGuildScheduledEventJSONBody,
    | "name"
    | "description"
    | "scheduled_start_time"
    | "scheduled_end_time"
    | "image"
    | "entity_type"
    | "channel_id"
    | "entity_metadata"
    | "privacy_level"
  >,
  Has<A.RESTPatchAPIGuildScheduledEventJSONBody, "status">,
  Has<A.RESTGetAPIAuditLogQuery, "user_id" | "action_type" | "before" | "after" | "limit">,
  Has<A.RESTGetAPIGuildMembersSearchQuery, "query" | "limit">,
  Has<A.RESTGetAPIChannelMessagesPinsQuery, "before" | "limit">,
  Has<A.RESTGetAPIInviteQuery, "with_counts">,
  Fits<A.RESTGetAPIChannelMessagesPinsResult["items"][number]["message"], R.RawMessage>,
  Has<
    A.RESTPostAPIChatInputApplicationCommandsJSONBody,
    "name_localizations" | "description_localizations" | "integration_types" | "contexts"
  >,
  Has<A.APIApplicationCommandOptionChoice, "name_localizations">,
];
export const locales: Same<`${A.Locale}`, R.Locale> = true;
type NoEnum<T> = T extends object ? { [K in keyof T]: NoEnum<T[K]> } : T extends number ? number : T;
type Loose<From, To> = NoEnum<From> extends NoEnum<To> ? true : false;
export const v07: [
  Loose<R.RawRadioGroup, A.APIRadioGroupComponent>,
  Loose<R.RawCheckboxGroup, A.APICheckboxGroupComponent>,
  Loose<R.RawCheckbox, A.APICheckboxComponent>,
  Loose<R.RawColorPicker, A.APIColorPickerComponent>,
  Loose<A.APICollapsibleComponent, R.RawCollapsible>,
  Loose<A.APIOverflowMenuComponent, R.RawOverflowMenu>,
  Loose<A.APIAutoModerationRule, R.RawAutoModRule>,
] = [true, true, true, true, true, true, true];
export type V07 = [
  Has<A.APIThumbnailComponent, "size">,
  Has<
    A.RESTPostAPIAutoModerationRuleJSONBody,
    | "name"
    | "event_type"
    | "trigger_type"
    | "trigger_metadata"
    | "actions"
    | "enabled"
    | "exempt_roles"
    | "exempt_channels"
  >,
  Has<A.RESTPostAPIGuildBulkBanJSONBody, "user_ids" | "delete_message_seconds">,
  Has<A.RESTPostAPIGuildBulkBanResult, "banned_users" | "failed_users">,
  Has<A.RESTPatchAPIChannelJSONBody, "available_tags" | "applied_tags" | "flags">,
  Has<A.RESTPostAPIGuildChannelJSONBody, "available_tags">,
  Has<A.RESTPostAPIApplicationEmojiJSONBody, "name" | "image">,
  Has<A.RESTGetAPIChannelThreadMembersQuery, "with_member" | "limit" | "after">,
  Has<A.RESTGetAPIChannelThreadsArchivedQuery, "before" | "limit">,
];
export const enums: [
  A.ComponentType.Collapsible,
  A.ComponentType.OverflowMenu,
  A.ComponentType.MenuActionItem,
  A.ComponentType.ColorPicker,
  A.MenuActionItemStyle.Danger,
  A.MenuActionItemStyle.Link,
  A.AutoModerationRuleTriggerType.MemberProfile,
  A.AutoModerationActionType.BlockMemberInteraction,
] = [24, 25, 26, 28, 2, 3, 6, 4];
export const v08: [
  Loose<A.APISoundboardSound, R.RawSound>,
  Loose<A.APIRoleColors, R.RawRole["colors"]>,
  Loose<A.APIStageInstance, R.RawStageInstance>,
] = [true, true, true];
export type V08 = [
  Has<A.RESTPostAPIGuildRoleJSONBody, "colors" | "icon" | "unicode_emoji">,
  Has<A.RESTPatchAPIGuildRolePositionsJSONBody[number], "id" | "position">,
  Has<
    A.RESTPostAPIStageInstanceJSONBody,
    "channel_id" | "topic" | "privacy_level" | "send_start_notification" | "guild_scheduled_event_id"
  >,
  Has<A.RESTPostAPIGuildSoundboardSoundJSONBody, "name" | "sound" | "volume" | "emoji_id" | "emoji_name">,
  Has<A.RESTPostAPISendSoundboardSoundJSONBody, "sound_id" | "source_guild_id">,
  Has<A.RESTPatchAPIGuildVoiceStateUserJSONBody, "channel_id" | "suppress">,
  Has<A.RESTPostAPIGuildStickerFormDataBody, "name" | "description" | "tags" | "file">,
  Has<A.RESTPostAPIChannelInviteJSONBody, "role_ids" | "target_user_ids">,
  Has<A.GatewayVoiceStateUpdateData, "guild_id" | "channel_id" | "self_mute" | "self_deaf">,
];
export const v11: [
  Loose<A.APIGuildPreview, R.RawGuildPreview>,
  Loose<A.APIGuildWidget, R.RawGuildWidget>,
  Loose<A.APIVoiceRegion, R.RawVoiceRegion>,
  Loose<A.APIGuildIntegration, R.RawIntegration>,
  Loose<A.GatewayApplicationCommandPermissionsUpdateDispatchData, R.RawCommandPermissions>,
] = [true, true, true, true, true];
export type V11 = [
  Has<A.RESTPostAPIChannelFollowersJSONBody, "webhook_channel_id">,
  Has<A.RESTPatchAPIGuildWidgetSettingsJSONBody, "enabled" | "channel_id">,
  Has<A.RESTPatchAPIChannelJSONBody, "rtc_region">,
  Has<A.GatewayRequestGuildMembersData, "guild_id" | "query" | "limit" | "user_ids" | "presences" | "nonce">,
];
