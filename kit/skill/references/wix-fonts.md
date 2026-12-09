# Wix catalog fonts you may use

Source: `wix-private/font-management` `packages/fonts-data/src/fonts-metadata/v1/metadata.json`, pulled 2026-11-25. Filter: open-licence providers (google, google-self-hosted, wix-madefor, open source) with `permissions: all`. Monotype and legacy fonts are left out: Wix licenses them, so codegen cannot load them from Fontsource.

Use the name exactly as written. A font variable holds that one name and nothing else (`--font-display: 'Bricolage Grotesque';`); the fallbacks go where it is used (`font-family: var(--font-display), sans-serif;`). A family not on this list is a fail, even if it looks like one that is (Inter Tight, Barlow Condensed, Hanken Grotesk are not).

## Sans / grotesk (the default voice) (87)

Aboreto, Alef, Almarai, Almoni DL Bold, Almoni DL Light, Almoni DL Regular, Anton, Anybody, Archivo, Asimon, Assistant, Atlas, Bai Jamjuree, Barlow, Basic, BM Hanna, Bricolage Grotesque, Cal Sans, DM Sans, Epilogue, Fahkwang, Familjen Grotesk, Fredoka, Google Sans, Google Sans Flex, Heebo, IBM Plex Sans, Instrument Sans, Inter, Jockey One, Josefin Sans, Jura, K2D, Kanit, Lato Light, League Spartan, Manrope, Marmelad, Mitr, Mixtape, Montserrat, Montserrat Black, Museum, Nanum Gothic, Nobile, Nunito Sans, Onest, Open Sans, Open Sans Condensed, Orbitron, Oswald, Oswald Extra Light, Oswald Medium, Overlock, Play, Poppins, Prompt, Public Sans, Questrial, Quicksand, Raleway, Roboto, Roboto Bold, Roboto Thin, Rubik, Sarabun, Secular One, Signika, Sora, Sora Light, Space Grotesk, Spinnaker, Stack Sans Headline, Stack Sans Notch, Stack Sans Text, Syne, Syne Extra Bold, Tiny5, Titillium, Unbounded, Varela Round, Wix Madefor Display, Wix Madefor Text, Work Sans, Zalando Sans, Zalando Sans Expanded, Zalando Sans SemiExpanded

## Serif (43)

Amiri, Averia Serif Libre, Bitter, Bodoni Moda, Calistoga, Caudex, Cinzel, Corben, Cormorant Garamond, Cormorant Garamond Light, Cormorant Garamond Semi Bold, Droid Naskh, EB Garamond, Enriqueta, Forum, Fraunces, Fraunces 120 Light, Fraunces 120 Semi Bold, Gloock, Hedvig Letters Serif, Hepta Slab, IBM Plex Serif, Imbue, Inknut Antiqua, Instrument Serif, Josefin Slab, Junge, Kodchasan, Libre Baskerville, Libre Caslon Text, Maitree, Marcellus, Montagu Slab, Noticia Text, Old Standard TT, Playfair Display, Pridi, Rozha One, Sail, Stint Ultra Condensed, Suez One, Taviraj, Trirong

## Monospace (data and measurement only) (7)

Azeret Mono, Fira Mono, Geist Mono, Google Sans Code, IBM Plex Mono, JetBrains Mono, Press Start 2P

## Display (14)

Barrio, Chelsea Market, Climate Crisis, DynaPuff, Fredericka the Great, Handjet, Kelly Slab, Modak, Monoton, Niconne, Pirata One, Spicy Rice, Tektur, UnifrakturMaguntia

## Script / hand (25)

Amatic SC, Caveat, Cookie, Damion, Dancing Script Regular, Homemade Apple, Just Me Again Down Here, Karantina Light, Lobster, Luxurious Script, Mansalva, Marck Script, Miss Fajardose, Mr De Haviland, Oi, Omes, Patrick Hand, Pinyon Script, Praise, Sacramento, Sarina, Sedgwick Ave, Sedgwick Ave Display, Sriracha, Yellowtail
