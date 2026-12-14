# CryptoVault — Ethereum Sepolia wallet

CryptoVault is a browser-based, non-custodial Ethereum wallet intended for Ethereum Sepolia testing.

## Security model

- Mnemonics and private keys are created or decrypted only in the browser.
- Private keys and recovery phrases are never sent to a backend.
- The browser stores only an ethers.js encrypted keystore JSON in IndexedDB.
- The wallet password is not stored and is required to decrypt the keystore.
- Sepolia is the only enabled network. Mainnet is not enabled.
- Transactions are signed locally and submitted to the Sepolia network.

## Testing

Open `cryptovault/index.html` through the deployed site or a local static server.

1. Create a wallet and choose a strong password.
2. Save the displayed recovery phrase offline.
3. Confirm the wallet address and QR code.
4. Obtain test ETH from a Sepolia faucet.
5. Refresh the balance and check recent blockchain activity.
6. Use the Send screen to estimate a Sepolia fee and sign a test transaction.

## Recovery

Use **Recover existing wallet** to import a valid Ethereum recovery phrase. The phrase is validated in the browser, encrypted locally with a password, and not transmitted.

Clearing browser data removes the encrypted keystore. The recovery phrase is required to restore it.
