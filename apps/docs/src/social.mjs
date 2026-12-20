// What a shared link shows, the same picture on every page (landing pages and docs).
// The images are rendered from social/*.html by social/render.mjs.
export const SITE = 'https://www.shortcutter.dev/';

/** @type {{ property?: string, name?: string, content: string }[]} */
export const SOCIAL_IMAGE = [
  { property: 'og:image', content: `${SITE}og.png` },
  { property: 'og:image:type', content: 'image/png' },
  { property: 'og:image:width', content: '1200' },
  { property: 'og:image:height', content: '630' },
  {
    property: 'og:image:alt',
    content:
      'shortcutter: Keyboard shortcuts for your web app. Next to it, a colourful keyboard with one red key pressed down.',
  },
];
