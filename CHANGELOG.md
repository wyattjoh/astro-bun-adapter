# [1.5.0](https://github.com/wyattjoh/astro-bun-adapter/compare/v1.4.0...v1.5.0) (2026-02-03)


### Features

* add x-astro-cache header to all response types ([de6ab7f](https://github.com/wyattjoh/astro-bun-adapter/commit/de6ab7ff58b0d1639a35ecd18a2637c6c180bab4))

# [1.4.0](https://github.com/wyattjoh/astro-bun-adapter/compare/v1.3.0...v1.4.0) (2026-02-03)


### Features

* add `staticCacheControl` config option for non-hashed static assets ([7a59cbd](https://github.com/wyattjoh/astro-bun-adapter/commit/7a59cbdfae5469fd52578b4472dc0eed8b55a0da))

# [1.3.0](https://github.com/wyattjoh/astro-bun-adapter/compare/v1.2.1...v1.3.0) (2026-02-02)


### Features

* add on-demand ISR cache expiration API ([a659f5c](https://github.com/wyattjoh/astro-bun-adapter/commit/a659f5c6974590105403209ff05626c14422fd34))

## [2.1.3](https://github.com/wyattjoh/astro-bun-adapter/compare/astro-bun-adapter-v2.1.2...astro-bun-adapter-v2.1.3) (2026-12-27)


### Bug Fixes

* accept Astro 6 in the peer dependency range ([1f0463a](https://github.com/wyattjoh/astro-bun-adapter/commit/1f0463a29d5ae0dd7975184f30c02a324364109d))

## [2.1.2](https://github.com/wyattjoh/astro-bun-adapter/compare/astro-bun-adapter-v2.1.1...astro-bun-adapter-v2.1.2) (2026-12-22)


### Bug Fixes

* **isr:** keep serving after a failed render ([083aef9](https://github.com/wyattjoh/astro-bun-adapter/commit/083aef92a23eefa4acf2917c68cd967731daafa3))
* respect `session: false` in the Astro config ([2ed470e](https://github.com/wyattjoh/astro-bun-adapter/commit/2ed470ecf6b7842cff894ef5388148fe52ab5ed7))
* return 400 for malformed request URLs ([58b906b](https://github.com/wyattjoh/astro-bun-adapter/commit/58b906b2d329e4dd20b898d659dcf079b342fd5b))

## [2.1.1](https://github.com/wyattjoh/astro-bun-adapter/compare/astro-bun-adapter-v2.1.0...astro-bun-adapter-v2.1.1) (2026-07-21)


### Bug Fixes

* **#2:** invalid path to clientDir, route pathnames on Windows ([#14](https://github.com/wyattjoh/astro-bun-adapter/issues/14)) ([31184c3](https://github.com/wyattjoh/astro-bun-adapter/commit/31184c3336e681fe4dca1a9ac95c38e5cf3c3a53))

## [2.1.0](https://github.com/wyattjoh/astro-bun-adapter/compare/astro-bun-adapter-v2.0.1...astro-bun-adapter-v2.1.0) (2026-05-12)


### Miscellaneous

* cut 2.1.0 release ([#9](https://github.com/wyattjoh/astro-bun-adapter/issues/9)) ([679488d](https://github.com/wyattjoh/astro-bun-adapter/commit/679488d28f106a2c48a59a3761ada2de73f5deb7))

## [2.0.1](https://github.com/wyattjoh/astro-bun-adapter/compare/astro-bun-adapter-v2.0.0...astro-bun-adapter-v2.0.1) (2026-04-06)


### Bug Fixes

* canonicalize static manifest headers to avoid duplicates ([e367e45](https://github.com/wyattjoh/astro-bun-adapter/commit/e367e4576b21f2ad7f40e1f7bded1945b9788f34))

## [2.0.0](https://github.com/wyattjoh/astro-bun-adapter/compare/astro-bun-adapter-v1.4.0...astro-bun-adapter-v2.0.0) (2026-04-06)


### ⚠ BREAKING CHANGES

* replace semantic-release with release-please
* Requires Astro 6. The adapter API has changed from createExports()/start() to top-level module execution with createApp().

### Features

* add `staticCacheControl` config option for non-hashed static assets ([7a59cbd](https://github.com/wyattjoh/astro-bun-adapter/commit/7a59cbdfae5469fd52578b4472dc0eed8b55a0da))
* add ISR support, biome/husky tooling, and CI checks ([2461f5d](https://github.com/wyattjoh/astro-bun-adapter/commit/2461f5dc7923db588b581ec8286050a95345aa12))
* add on-demand ISR cache expiration API ([a659f5c](https://github.com/wyattjoh/astro-bun-adapter/commit/a659f5c6974590105403209ff05626c14422fd34))
* add structured debug logging via debug package ([f9555da](https://github.com/wyattjoh/astro-bun-adapter/commit/f9555dae614eeb678d3004fef8527ba598ac38c2))
* add x-astro-cache header to all response types ([de6ab7f](https://github.com/wyattjoh/astro-bun-adapter/commit/de6ab7ff58b0d1639a35ecd18a2637c6c180bab4))
* initial astro bun adapter implementation ([387905f](https://github.com/wyattjoh/astro-bun-adapter/commit/387905f29f71a51ca5fe7a591e166844717396e5))
* **isr:** add ISR caching for image endpoint responses ([9b10244](https://github.com/wyattjoh/astro-bun-adapter/commit/9b1024432178fce69ab703f8b2bf7ab459ee96ae))
* **isr:** add two-tier disk-backed LRU cache with CBOR serialization ([0fce4ed](https://github.com/wyattjoh/astro-bun-adapter/commit/0fce4edcfe6022f04ac043b34d0369c7e085ba71))
* **isr:** make memory cache pre-fill opt-in ([2ec2f1d](https://github.com/wyattjoh/astro-bun-adapter/commit/2ec2f1d35c66fa24e25d2bfca17ae20d766df02f))
* migrate to Astro 6 adapter API ([a2d147a](https://github.com/wyattjoh/astro-bun-adapter/commit/a2d147ac3f66b8dbb1db73a9eefeb73104de0663))
* serve pre-rendered pages via static file route aliases ([2e07a18](https://github.com/wyattjoh/astro-bun-adapter/commit/2e07a1878a46acf4ea917f3ce6f1e1fdb2bc2027))


### Bug Fixes

* add PR CI triggers, build step, and release-please permissions ([484a997](https://github.com/wyattjoh/astro-bun-adapter/commit/484a9970783f1116461c432ef9413175f79cd2ef))
* address code review issues in server and ISR cache ([594bf64](https://github.com/wyattjoh/astro-bun-adapter/commit/594bf64b36ff701de2b11b28de84019668cb7fa7))
* correct base path handling for server islands and image endpoint ([1328aea](https://github.com/wyattjoh/astro-bun-adapter/commit/1328aea8f9f3ec6d12e90369df1e186c36adc184))
* defer ISR cacheDir default to server runtime ([963719a](https://github.com/wyattjoh/astro-bun-adapter/commit/963719ab5c36d5904e06eb9c531606eb21e78ca6))
* externalize virtual module import in bunup build config ([306049a](https://github.com/wyattjoh/astro-bun-adapter/commit/306049a7735f2e6a3a910cac47d7f671a9efb1bb))


### CI

* replace semantic-release with release-please ([bb56000](https://github.com/wyattjoh/astro-bun-adapter/commit/bb56000c26004ed8a1fc92e81a25e5e849fd1c87))

## [1.2.1](https://github.com/wyattjoh/astro-bun-adapter/compare/v1.2.0...v1.2.1) (2026-01-31)


### Bug Fixes

* defer ISR cacheDir default to server runtime ([963719a](https://github.com/wyattjoh/astro-bun-adapter/commit/963719ab5c36d5904e06eb9c531606eb21e78ca6))

# [1.2.0](https://github.com/wyattjoh/astro-bun-adapter/compare/v1.1.0...v1.2.0) (2026-01-31)


### Bug Fixes

* address code review issues in server and ISR cache ([594bf64](https://github.com/wyattjoh/astro-bun-adapter/commit/594bf64b36ff701de2b11b28de84019668cb7fa7))


### Features

* **isr:** add ISR caching for image endpoint responses ([9b10244](https://github.com/wyattjoh/astro-bun-adapter/commit/9b1024432178fce69ab703f8b2bf7ab459ee96ae))
* add structured debug logging via debug package ([f9555da](https://github.com/wyattjoh/astro-bun-adapter/commit/f9555dae614eeb678d3004fef8527ba598ac38c2))
* **isr:** add two-tier disk-backed LRU cache with CBOR serialization ([0fce4ed](https://github.com/wyattjoh/astro-bun-adapter/commit/0fce4edcfe6022f04ac043b34d0369c7e085ba71))
* **isr:** make memory cache pre-fill opt-in ([2ec2f1d](https://github.com/wyattjoh/astro-bun-adapter/commit/2ec2f1d35c66fa24e25d2bfca17ae20d766df02f))
* serve pre-rendered pages via static file route aliases ([2e07a18](https://github.com/wyattjoh/astro-bun-adapter/commit/2e07a1878a46acf4ea917f3ce6f1e1fdb2bc2027))

# [1.1.0](https://github.com/wyattjoh/astro-bun-adapter/compare/v1.0.0...v1.1.0) (2026-01-29)


### Features

* add ISR support, biome/husky tooling, and CI checks ([2461f5d](https://github.com/wyattjoh/astro-bun-adapter/commit/2461f5dc7923db588b581ec8286050a95345aa12))

# 1.0.0 (2026-01-29)


### Features

* initial astro bun adapter implementation ([387905f](https://github.com/wyattjoh/astro-bun-adapter/commit/387905f29f71a51ca5fe7a591e166844717396e5))
