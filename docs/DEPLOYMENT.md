# Deployment and verification

**Network** GenLayer Studionet, chain ID 61999

**Contract** `0x58DD35eDA0Eb7dE0d6660a40172df821E022e7a9`

The contract was deployed with the GenLayerJS SDK over the hosted Studio RPC. The SHA-256 of the on-chain source matches the Python file in this package. [GenLayer Studio](https://studio.genlayer.com/contracts?import-contract=0x58DD35eDA0Eb7dE0d6660a40172df821E022e7a9) · [Contract explorer](https://explorer-studio.genlayer.com/address/0x58DD35eDA0Eb7dE0d6660a40172df821E022e7a9)

## Finalized transactions

- [Deployment](https://explorer-studio.genlayer.com/tx/0x6bf325809c51c7e46dc291629ffb3e58c9b99e945d5dc98700ec40e84945f91b)
- [Leaflet docs](https://explorer-studio.genlayer.com/tx/0xc3feba8fa48dc09888b5c84b9b61269eeae961c46ee7e03a3a4a5179dc49dc06)
- [Geopy docs](https://explorer-studio.genlayer.com/tx/0xc6d745ebc984124aa1a84fb9b92a483ce34c96d85ec4856ba39cf61a0a547490)
- [Browser wallet flow](https://explorer-studio.genlayer.com/tx/0x56d0e1bfbb03f536b3a30a6439a5afaa9dd3e010b2391af42217b81f0fa6228c)

The [deployment proof](../verification/studionet.json) contains the record IDs, reports and fingerprints. The [wallet proof](../verification/wallet-smoke.json) records a finalized write from the application's EIP-1193 flow using a disposable Studionet signer. The desktop and mobile layouts, live verification and JSON download were also checked in Chromium.

## Reproduce the verification

Use Node.js 22.12+ and run `npm ci`.

```sh
npm run verify:live
```

The verifier compares local and deployed source bytes, checks finalized receipts and report fingerprints, and fetches the external evidence again. If your environment requires an HTTPS proxy, use Node 24 and run `node --use-env-proxy scripts/verify-live.mjs`. A changed upstream notice will surface as a verification mismatch for a historical snapshot. The browser verifies a historical report against the finalized chain state.

## Deploy another instance

In GenLayer Studio, upload `contracts/map_use_review.py` and deploy with the empty constructor. Append `?contract=0x…` to the app URL to use your deployment. [Studio deployment guide](https://docs.genlayer.com/developers/intelligent-contracts/tools/genlayer-studio/deploying-contract)

To replay the real cases on a fresh instance using a faucet-funded disposable signer, run:

```sh
node scripts/studionet-demo.mjs local-deployment
```

Reuse the same output directory to resume an interrupted run. The directory contains a wallet key for the disposable signer. Keep that directory local. Put a new, verified proof in `verification/studionet.json` and rebuild the bundled frontend to distribute your own demo.
