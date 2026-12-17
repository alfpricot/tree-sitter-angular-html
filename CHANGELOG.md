# Changelog

## 1.2.1 (2026-12-17)

### Bug Fixes

* **release:** hold the registry publishes when the Python build is cancelled (#47)

## 1.2.0 (2026-12-11)

### Features

* add Python and Go bindings (#37)

### Bug Fixes

* **ci:** drop matrix expressions from job names (#42)
* **scanner:** keep unfinished arrow parameter lists local in recovery (#41) (#30)
* **release:** check the registries before the prebuild and auth steps (#36)

## 1.1.0 (2026-12-09)

### Features

* **grammar:** parse arrow functions in template expressions (#31)

## 1.0.2 (2026-12-08)

### Bug Fixes

* **deps:** accept any cc 1.x release from 1.10 on (#28) (#27)

## 1.0.1 (2026-11-24)

### Bug Fixes

* **grammar:** accept string literals wrapped across lines (#20) (#19)

## 1.0.0 (2026-11-07)

### Breaking Changes

* **grammar:** parse ICU messages as icu_expression nodes (#14)
* **grammar:** match Angular on object keys and @for track and accept entity operators (#13)
* **scanner:** close paragraphs and table parts per HTML and match script ends in ASCII (#11)

## 0.2.0 (2026-10-29)

### Features

* add tree-sitter grammar for Angular HTML templates

### Bug Fixes

* **scanner:** end script and style raw text at the right end tag (#7)

### Performance

* **scanner:** drop per-token allocations and libc calls from the scan path (#6)
