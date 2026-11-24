/**
 * Probes for components that class names cannot reveal.
 *
 * Most clusters in the audit have no CSS prefix (they were found as files in
 * service repositories), so detection falls back to matching names. A few
 * components have no naming signal at all: a QR code is an image, dark mode is
 * a colour-scheme setting and a toggle. Probes describe those by structure,
 * attributes or visible text.
 *
 * Each probe lists the cluster keys it counts towards, and either `any` (one
 * rule must match) or `all` (every rule must match). A rule is a CSS selector,
 * optionally narrowed by a pattern tested against the listed attributes (the
 * special name `text` means the element's text content). Probes naming a
 * cluster that is not in clusters.json are ignored, and a test checks the keys.
 */

const LABELS = ['text', 'aria-label', 'alt', 'title', 'id', 'class', 'name']

export const probes = [
  {
    id: 'qr-code-image',
    keys: ['qr-code'],
    any: [
      {
        selector: 'img, svg, canvas, figure, [role=img], div',
        attrs: ['alt', 'aria-label', 'title', 'class', 'id', 'src'],
        pattern: /qr[-_ ]?code/i
      }
    ]
  },
  {
    id: 'theme-toggle-control',
    keys: ['theme-toggle'],
    any: [
      {
        selector: 'button, a, [role=switch], input[type=checkbox], input[type=radio], select',
        attrs: LABELS,
        pattern: /(dark|light|high[- ]contrast)[\s-]*(mode|theme)|theme[\s-]*(toggle|switch|selector)|colou?r[\s-]*scheme/i
      }
    ]
  },
  {
    id: 'theme-support',
    keys: ['theme-provider'],
    any: [
      { selector: 'meta[name=color-scheme], meta[name=theme-color][media*=prefers-color-scheme]' },
      { selector: '[data-theme], [data-color-scheme], [data-color-mode], html.dark, html.dark-mode' }
    ]
  },
  {
    id: 'accessibility-statement-link',
    keys: ['accessibility-statement'],
    any: [{ selector: 'a[href]', attrs: ['text'], pattern: /^\s*accessibility( statement)?\s*$/i }]
  },
  {
    id: 'sign-in-link',
    keys: ['sign-in'],
    any: [{ selector: 'a[href], button', attrs: ['text'], pattern: /^\s*(sign|log)[\s-]?in\b/i }]
  },
  {
    id: 'sign-out-link',
    keys: ['sign-out'],
    any: [{ selector: 'a[href], button', attrs: ['text'], pattern: /^\s*(sign|log)[\s-]?out\b/i }]
  },
  {
    id: 'timeout-dialog',
    keys: ['timeout-warning', 'session-timeout', 'timeout'],
    any: [
      {
        selector: 'dialog, [role=dialog], [role=alertdialog], [class*=timeout], [id*=timeout], [data-module*=timeout]',
        attrs: ['class', 'id', 'data-module', 'text'],
        pattern: /time-?out|(session|you).{0,50}(will|about to).{0,30}(expire|time out|signed out)/i
      }
    ]
  },
  {
    id: 'map-widget',
    keys: ['map'],
    any: [
      {
        selector:
          '.leaflet-container, .mapboxgl-map, .maplibregl-map, .ol-viewport, .gm-style, [class*=esri-view], ' +
          'gmp-map, iframe[src*="google.com/maps"], iframe[src*="openstreetmap"], iframe[src*="arcgis"]'
      }
    ]
  },
  {
    id: 'embedded-video',
    keys: ['video-player', 'video'],
    any: [
      {
        selector:
          'video, iframe[src*=youtube], iframe[src*=youtu\\.be], iframe[src*=vimeo], iframe[src*=brightcove]'
      }
    ]
  },
  {
    id: 'postcode-lookup-form',
    keys: ['postcode-lookup'],
    all: [
      { selector: 'input', attrs: ['autocomplete', 'name', 'id', 'text'], pattern: /postal-code|post-?code/i },
      { selector: 'button, input[type=submit], a', attrs: ['text', 'value'], pattern: /find (an )?address|look ?up|search (for )?(an )?address/i }
    ]
  },
  {
    id: 'time-fields',
    keys: ['time-input'],
    all: [
      { selector: 'input, select', attrs: ['name', 'id', 'autocomplete'], pattern: /(^|[-_\]])(hours?|hh)($|[-_\[])/i },
      { selector: 'input, select', attrs: ['name', 'id', 'autocomplete'], pattern: /(^|[-_\]])(minutes?|mm)($|[-_\[])/i }
    ]
  },
  {
    id: 'print-link',
    keys: ['print-link'],
    any: [{ selector: 'a, button', attrs: ['text'], pattern: /^\s*print( this page| page)?\s*$/i }]
  },
  {
    id: 'back-to-top-link',
    keys: ['back-to-top'],
    any: [{ selector: 'a, button', attrs: ['text'], pattern: /back to top/i }]
  },
  {
    id: 'share-link',
    keys: ['share-link'],
    any: [{ selector: 'a, button', attrs: ['text'], pattern: /^\s*share( this page)?\s*$/i }]
  },
  {
    id: 'export-button',
    keys: ['export-button'],
    any: [{ selector: 'a, button', attrs: ['text'], pattern: /^\s*export\b|download (as )?(csv|excel|xlsx)/i }]
  },
  {
    id: 'progress-indicator',
    keys: ['progress-bar'],
    any: [{ selector: 'progress, [role=progressbar]' }]
  },
  {
    id: 'tooltip',
    keys: ['tooltip'],
    any: [{ selector: '[role=tooltip], [data-tooltip], [data-bs-toggle=tooltip]' }]
  },
  {
    id: 'modal-dialog',
    keys: ['modal'],
    any: [{ selector: 'dialog, [role=dialog][aria-modal=true], [role=alertdialog]' }]
  },
  {
    id: 'switch-control',
    keys: ['switch', 'toggle'],
    any: [{ selector: '[role=switch]' }]
  },
  {
    id: 'carousel',
    keys: ['carousel'],
    any: [
      {
        selector:
          '[aria-roledescription=carousel], [class*=carousel], [class*=swiper], [class*=slick-slider], .splide'
      }
    ]
  },
  {
    id: 'rich-text-editor',
    keys: ['rich-text-editor'],
    any: [
      {
        selector:
          '[contenteditable=true], .ql-editor, .tox-tinymce, .ProseMirror, .ck-editor, [class*=wysiwyg]'
      }
    ]
  },
  {
    id: 'date-picker',
    keys: ['date-picker'],
    any: [
      {
        selector:
          'input[type=date], [class*=datepicker], [class*=date-picker], .flatpickr-input, .pika-single'
      }
    ]
  },
  {
    id: 'slider',
    keys: ['slider'],
    any: [{ selector: 'input[type=range], [role=slider]' }]
  },
  {
    id: 'chat-widget',
    keys: ['chat'],
    any: [
      {
        selector: '[class*=webchat], [id*=webchat], [class*=livechat], [id*=livechat], iframe[src*=chat]'
      }
    ]
  },
  {
    id: 'language-toggle',
    keys: ['language-navigation', 'language-select'],
    any: [
      {
        selector: 'a[hreflang], a[lang], button[lang]',
        attrs: ['text'],
        pattern: /^\s*(cymraeg|welsh|english|gaeilge|gàidhlig)\s*$/i
      }
    ]
  }
]
