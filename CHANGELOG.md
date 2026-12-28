# [1.5.0](https://github.com/wyattjoh/astro-bun-adapter/compare/v1.4.0...v1.5.0) (2026-02-03)


### Features

* add x-astro-cache header to all response types ([de6ab7f](https://github.com/wyattjoh/astro-bun-adapter/commit/de6ab7ff58b0d1639a35ecd18a2637c6c180bab4))

# [1.4.0](https://github.com/wyattjoh/astro-bun-adapter/compare/v1.3.0...v1.4.0) (2026-02-03)


### Features

* add `staticCacheControl` config option for non-hashed static assets ([7a59cbd](https://github.com/wyattjoh/astro-bun-adapter/commit/7a59cbdfae5469fd52578b4472dc0eed8b55a0da))

# [1.3.0](https://github.com/wyattjoh/astro-bun-adapter/compare/v1.2.1...v1.3.0) (2026-02-02)


### Features

* add on-demand ISR cache expiration API ([a659f5c](https://github.com/wyattjoh/astro-bun-adapter/commit/a659f5c6974590105403209ff05626c14422fd34))

## [2.2.2](https://github.com/wyattjoh/astro-bun-adapter/compare/astro-bun-adapter-v2.2.1...astro-bun-adapter-v2.2.2) (2026-12-28)


### Bug Fixes

* serve prerendered pages at their trailing-slash URL ([b154a2f](https://github.com/wyattjoh/astro-bun-adapter/commit/b154a2f72391b5f8445c6606725beed5a62fde22))
* serve static files under the base path ([c2aff85](https://github.com/wyattjoh/astro-bun-adapter/commit/c2aff852659cbf1f303927d1d7dce1db189437a9))

## [2.2.1](https://github.com/wyattjoh/astro-bun-adapter/compare/astro-bun-adapter-v2.2.0...astro-bun-adapter-v2.2.1) (2026-12-28)


### Bug Fixes

* run the build output from any directory ([b882249](https://github.com/wyattjoh/astro-bun-adapter/commit/b8822493afa80b91a26970047441f697935b2015))
* serve prerendered error pages from disk ([ecdff4e](https://github.com/wyattjoh/astro-bun-adapter/commit/ecdff4e022c825a66dedd0a3742f6cd135a6a5d4))

## [2.2.0](https://github.com/wyattjoh/astro-bun-adapter/compare/astro-bun-adapter-v2.1.3...astro-bun-adapter-v2.2.0) (2026-12-28)


### Features

* expose idleTimeout and maxRequestBodySize for Bun.serve ([e8998dc](https://github.com/wyattjoh/astro-bun-adapter/commit/e8998dcf2b799bee52d055ac8f0670e5db98d997))


### Bug Fixes

* drain active requests before shutting down the Bun server ([003e6b1](https://github.com/wyattjoh/astro-bun-adapter/commit/003e6b11ca691cf2590712db87aa95ebd38c4cc8))
* **isr:** bypass the page cache for requests with query strings ([2f7bb37](https://github.com/wyattjoh/astro-bun-adapter/commit/2f7bb374c06d7acdbb21a91fb94181f8954cef9a))
* **isr:** expire persisted pages before the disk index has loaded ([a7ce122](https://github.com/wyattjoh/astro-bun-adapter/commit/a7ce12204a6ccc8a28c41fab56c60133bb7a690d))
* **isr:** handle failed background revalidation without unhandled rejections ([e2fa64e](https://github.com/wyattjoh/astro-bun-adapter/commit/e2fa64e64428e2bebb34016269045463634f3f00))
* **isr:** keep an expired entry from returning through a pending disk read ([7d4891b](https://github.com/wyattjoh/astro-bun-adapter/commit/7d4891bc2e3e571d1d8655c5e3a0c62e6641bb3d))
* **isr:** keep page paths with an encoded ? out of image cache keys ([8c7020f](https://github.com/wyattjoh/astro-bun-adapter/commit/8c7020f15b948a09d711c74db60609db074996d9))
* **isr:** never cache 5xx responses ([33508ef](https://github.com/wyattjoh/astro-bun-adapter/commit/33508efc4ab93bc3588b29d622ae092f95db43bf))
* **isr:** pass the client address to Astro on origin renders ([0c2a4e3](https://github.com/wyattjoh/astro-bun-adapter/commit/0c2a4e3f72b0059544c559b11fbb1ac9b5ab86db))
* **isr:** prevent pending renders from repopulating expired paths ([4460839](https://github.com/wyattjoh/astro-bun-adapter/commit/4460839d2907981cec499f40ae91d103dc45235d))
* **isr:** skip buffering and waiting on uncacheable streams ([f908995](https://github.com/wyattjoh/astro-bun-adapter/commit/f90899547e7cdc446d4d9ebad26039472fa08243))
* **isr:** skip shared caching for varying and private responses ([f3b303a](https://github.com/wyattjoh/astro-bun-adapter/commit/f3b303ab56f0a07be922c34dd9cfaf3451964f43))
* require Bun 1.0.27, the first release that renders pages ([bf41054](https://github.com/wyattjoh/astro-bun-adapter/commit/bf410545f98607762174334fa9dfbdd24fce0627))
* respect Astro's serverIslands.routePrefix when bypassing ISR ([c748666](https://github.com/wyattjoh/astro-bun-adapter/commit/c748666c8189717af4e4959b03f2c2374d1cbee3))
* use the forwarded client address behind a trusted proxy ([09a5b9b](https://github.com/wyattjoh/astro-bun-adapter/commit/09a5b9b03831e3700976996df3209ce43d9a6787))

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
