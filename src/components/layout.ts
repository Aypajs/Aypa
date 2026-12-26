import type {
  RawButton,
  RawContainer,
  RawFile,
  RawMediaGallery,
  RawSection,
  RawSeparator,
  RawTextDisplay,
  RawThumbnail,
} from "../types/index.js";

export interface MediaOptions {
  /** Read out by screen readers. */
  description?: string;
  /** Hides the image until it is clicked. */
  spoiler?: boolean;
}

export interface GalleryItem extends MediaOptions {
  /** A link, or the name of a file in the same message's `files`. */
  image: string;
}

export interface ContainerOptions {
  /** The color of the line on the left, such as `0x439cfb`. */
  color?: number;
  /** Hides everything inside until it is clicked. */
  spoiler?: boolean;
}

export interface SeparatorOptions {
  /** Whether to draw a line. Default: true. */
  line?: boolean;
  /** Default: "small". */
  spacing?: "small" | "large";
}

/** Text with markdown, including headings and lists. */
export function text(content: string): RawTextDisplay {
  return { type: 10, content };
}

/** One to three texts with a button or image on the right. */
export function section(content: string | readonly string[], accessory: RawButton | RawThumbnail): RawSection {
  return { type: 9, components: [content].flat().map((part) => text(part as string)), accessory };
}

/** A small image for a `section()`. Takes a link, or the name of a file in the same message's `files`. */
export function thumbnail(image: string, { description, spoiler }: MediaOptions = {}): RawThumbnail {
  return { type: 11, media: media(image), description, spoiler };
}

/** One to ten images or videos. Takes links, or names of files in the same message's `files`. */
export function gallery(...items: (string | GalleryItem)[]): RawMediaGallery {
  return {
    type: 12,
    items: items.map((item) => {
      const { image, description, spoiler } = typeof item === "string" ? { image: item } : item;
      return { media: media(image), description, spoiler };
    }),
  };
}

/** Shows a file from the same message's `files`, by name. */
export function file(name: string, { spoiler }: { spoiler?: boolean } = {}): RawFile {
  return { type: 13, file: media(name), spoiler };
}

/** Space between two parts, with a line unless you turn it off. */
export function separator({ line, spacing }: SeparatorOptions = {}): RawSeparator {
  return { type: 14, divider: line, spacing: spacing && (spacing === "large" ? 2 : 1) };
}

/** A box around other parts. */
export function container(parts: RawContainer["components"]): RawContainer;
export function container(options: ContainerOptions, parts: RawContainer["components"]): RawContainer;
export function container(
  first: ContainerOptions | RawContainer["components"],
  second?: RawContainer["components"],
): RawContainer {
  const [options, components] = Array.isArray(first) ? [{}, first] : [first, second ?? []];
  return { type: 17, components, accent_color: options.color, spoiler: options.spoiler };
}

function media(source: string): { url: string } {
  return { url: source.includes("://") ? source : `attachment://${source}` };
}
