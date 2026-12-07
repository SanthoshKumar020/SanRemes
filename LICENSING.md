# Licensing

SanRemes is built on the open-source OpenMausBot project by Milind Soni
(https://github.com/milind-soni/OpenMausBot), open source under the [Apache License
2.0](LICENSE), also Apache 2.0; see
[NOTICE](NOTICE) for the copyright and attribution notices SanRemes keeps.

## No enterprise layer in SanRemes

Upstream ships an `enterprise/` folder that is source-available under its own
OpenMausBot Enterprise License, not Apache 2.0. SanRemes does not include it:
the folder was deleted, so there are no enterprise features, no license key,
and no hosted/white-label offering here. The server reports
`{"edition":"oss"}`. The edition is reported by the static module
`server/edition.ts`, which always reports the open-source edition.

## Contributions

Contribute under Apache 2.0. No DCO sign-off or CLA is required. Submit only
code you wrote or have the right to contribute.

## Third-party components and trademarks

Bundled third-party software keeps its own licenses; notices, license texts,
source locations and the SBOM are listed in [NOTICE](NOTICE) and
[`third_party/`](third_party/). The OpenMausBot and MausBot names and the
mascot are trademarks of Supamaus Software Private Limited; the Apache License
does not grant trademark rights (section 6). SanRemes does not use those names or the mascot in its branding.
