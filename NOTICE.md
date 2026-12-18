# APIGate notices

APIGate project source is licensed under [Apache-2.0](LICENSE). Third-party components retain their own terms. The project name and marks identify the project and do not imply endorsement.

- Cloudflare runtime declarations in `worker-configuration.d.ts` are generated with Wrangler. See [runtime license](notices/Apache-2.0-runtime-types.txt).
- The documentation build copies the Geist font. See [SIL Open Font License](notices/geist.txt).
- The build uses Fumadocs and Scalar. See the [dependency inventory](docs/dependencies.tsv) for package versions, declared licenses and notice hashes on the reference platform. Consult the installed packages for their full notices, including platform-specific dependencies, before redistributing bundled artifacts.
- The terminal recording shows synthetic requests from the included CLI test. Rebuild it with VHS. The animated diagrams and badges are repository assets.

The compiled application in `console/` is distributed for running APIGate. It is separate from the Apache-licensed source. Keep its third-party notices and do not extract individual interface assets or components for reuse.

The [editable APIGate logo](docs-site/public/apigate.svg) is based on the project owner's artwork. It was traced locally with [Baidu Unlimited-SVG](https://github.com/baidu/Unlimited-SVG) using the [MLX runner](https://github.com/Anionex/unlimited-svg-mlx), then refined for the original lettering, alignment and cut corners. Run `node scripts/brand.mjs` after editing its outlines to update the docs and both README banners.
