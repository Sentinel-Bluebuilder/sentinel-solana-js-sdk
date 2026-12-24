# Sentinel Solana JS SDK

A typed JavaScript SDK for the Sentinel program on Solana, modelled on the official Go SDK. Written in TypeScript, built
on [`@solana/kit`](https://github.com/anza-xyz/kit). It has no code that opens a tunnel.

**Not released yet.** There is no package on npm, and everything can still change.

## Checks

```sh
npm ci --ignore-scripts
npm run check-generate  # the program clients match the interfaces in idl/
npm run typecheck
npm run lint
npm test
```

## License

**Built on Sentinel.** <https://sentinel.co>

The [Sentinel dVPN License](LICENSE) applies. Among its terms: the code may be used only with the Sentinel program on
Solana, and an application that uses it must visibly show the words "Built on Sentinel." with a link to
<https://sentinel.co>.
