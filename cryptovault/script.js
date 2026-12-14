import { HDNodeWallet, Wallet, JsonRpcProvider, formatEther, parseEther, isAddress, getAddress } from "https://esm.sh/ethers@6.13.4";
import QRCode from "https://esm.sh/qrcode@1.5.4";

const RPC_URLS = [
  "https://ethereum-sepolia.publicnode.com",
  "https://rpc.sepolia.org",
  "https://sepolia.gateway.tenderly.co"
];
const CHAIN_ID = 11155111;
const DB_NAME = "cryptovault-wallet";
const STORE_NAME = "wallet";

const setupView = document.querySelector("#setup-view");
const walletView = document.querySelector("#wallet-view");
const setupStatus = document.querySelector("#setup-status");
const unlockExisting = document.querySelector("#unlock-existing");
const ethBalance = document.querySelector("#eth-balance");
const walletAddress = document.querySelector("#wallet-address");
const receiveAddress = document.querySelector("#receive-address");
const walletStatus = document.querySelector("#wallet-status");
const activityList = document.querySelector("#activity-list");

const passwordDialog = document.querySelector("#password-dialog");
const passwordForm = document.querySelector("#password-form");
const passwordTitle = document.querySelector("#password-dialog-title");
const passwordEyebrow = document.querySelector("#password-dialog-eyebrow");
const passwordDescription = document.querySelector("#password-dialog-description");
const passwordInput = document.querySelector("#wallet-password");
const passwordConfirmWrap = document.querySelector("#password-confirm-wrap");
const passwordConfirm = document.querySelector("#wallet-password-confirm");
const passwordError = document.querySelector("#password-error");

const recoveryDialog = document.querySelector("#recovery-dialog");
const recoveryForm = document.querySelector("#recovery-form");
const recoveryPhrase = document.querySelector("#recovery-phrase");
const recoveryError = document.querySelector("#recovery-error");
const backupDialog = document.querySelector("#backup-dialog");
const backupPhrase = document.querySelector("#backup-phrase");
const backupConfirmation = document.querySelector("#backup-confirmation");
const backupError = document.querySelector("#backup-error");
const finishCreate = document.querySelector("#finish-create");

const sendDialog = document.querySelector("#send-dialog");
const sendForm = document.querySelector("#send-form");
const sendRecipient = document.querySelector("#send-recipient");
const sendAmount = document.querySelector("#send-amount");
const sendSummary = document.querySelector("#send-summary");
const sendError = document.querySelector("#send-error");
const confirmSend = document.querySelector("#confirm-send");

let passwordAction = "create";
let pendingWallet = null;
let pendingMnemonic = null;
let unlockedWallet = null;
let savedAddress = null;
let sendEstimate = null;

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) database.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function readSavedWallet() {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = database.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get("primary");
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
}

async function saveEncryptedWallet(value) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(value, "primary");
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
}

async function getProvider() {
  let lastError = null;
  for (const url of RPC_URLS) {
    try {
      const provider = new JsonRpcProvider(url, CHAIN_ID);
      await provider.getNetwork();
      return provider;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error("No Sepolia RPC endpoint was reachable.");
}

function setStatus(message, isError = false) {
  setupStatus.textContent = message;
  setupStatus.style.color = isError ? "#ff9b9d" : "#8ed3b0";
}

function openPasswordDialog(action) {
  passwordAction = action;
  passwordError.textContent = "";
  passwordInput.value = "";
  passwordConfirm.value = "";
  passwordTitle.textContent = action === "unlock" ? "Unlock your wallet" : "Set a wallet password";
  passwordEyebrow.textContent = action === "unlock" ? "LOCAL WALLET" : "WALLET SECURITY";
  passwordDescription.textContent = action === "unlock"
    ? "This password decrypts the encrypted wallet saved in this browser."
    : "Choose a strong password with at least 12 characters. It is never stored or sent anywhere.";
  passwordConfirmWrap.hidden = action === "unlock";
  passwordConfirm.disabled = action === "unlock";
  passwordInput.autocomplete = action === "unlock" ? "current-password" : "new-password";
  passwordDialog.showModal();
  passwordInput.focus();
}

async function encryptAndSave(wallet, password) {
  setStatus("Encrypting wallet locally...");
  const encryptedJson = await wallet.encrypt(password);
  await saveEncryptedWallet({
    address: wallet.address,
    encryptedJson,
    createdAt: new Date().toISOString(),
    chainId: CHAIN_ID
  });
  return wallet;
}

function showWallet(wallet) {
  unlockedWallet = wallet;
  setupView.hidden = true;
  walletView.hidden = false;
  savedAddress = wallet.address;
  walletAddress.textContent = wallet.address;
  receiveAddress.textContent = wallet.address;
  pendingWallet = null;
  pendingMnemonic = null;
  renderAddressQr(wallet.address);
  void refreshWallet();
  void refreshHistory();
}

async function renderAddressQr(address) {
  const canvas = document.querySelector("#address-qr");
  await QRCode.toCanvas(canvas, address, { width: 180, margin: 2, color: { dark: "#08111f", light: "#ffffff" } });
}

async function refreshWallet() {
  if (!unlockedWallet) return;
  walletStatus.textContent = "Reading Sepolia balance...";
  try {
    const provider = await getProvider();
    const balance = await provider.getBalance(unlockedWallet.address);
    ethBalance.textContent = Number(formatEther(balance)).toLocaleString("en-US", {
      minimumFractionDigits: 4,
      maximumFractionDigits: 6
    });
    walletStatus.textContent = `Connected · Block ${await provider.getBlockNumber()}`;
  } catch (error) {
    walletStatus.textContent = `Could not read the network: ${error.shortMessage || error.message}`;
  }
}

async function refreshHistory() {
  if (!savedAddress) return;
  activityList.innerHTML = '<p class="empty-state">Loading blockchain activity...</p>';
  try {
    const response = await fetch(`https://eth-sepolia.blockscout.com/api/v2/addresses/${savedAddress}/transactions`);
    if (!response.ok) throw new Error(`History request failed (${response.status}).`);
    const payload = await response.json();
    const transactions = payload.items || payload.transactions || [];
    if (!transactions.length) {
      activityList.innerHTML = '<p class="empty-state">No transactions found for this address on Sepolia.</p>';
      return;
    }
    activityList.replaceChildren();
    transactions.slice(0, 25).forEach((tx) => {
      const hash = tx.hash || tx.transaction_hash || "";
      const from = tx.from?.hash || tx.from || "";
      const to = tx.to?.hash || tx.to || "";
      const outgoing = from.toLowerCase() === savedAddress.toLowerCase();
      const value = tx.value ? formatEther(tx.value) : "0";
      const timestamp = tx.timestamp ? new Date(tx.timestamp) : null;
      const status = tx.status || tx.result || "unknown";
      const row = document.createElement("article");
      row.className = "activity-row";
      row.innerHTML = `
        <span class="activity-direction">${outgoing ? "↗" : "↓"}</span>
        <div class="activity-details">
          <strong>${outgoing ? "Sent" : "Received"} ETH</strong>
          <span>${timestamp && !Number.isNaN(timestamp.getTime()) ? timestamp.toLocaleString() : "Time unavailable"} · ${status}</span>
        </div>
        <div class="activity-amount">${outgoing ? "−" : "+"}${Number(value).toPrecision(6)} ETH
          <small><a href="https://sepolia.etherscan.io/tx/${hash}" target="_blank" rel="noopener">${hash ? `${hash.slice(0, 12)}…` : "View transaction"}</a></small>
        </div>`;
      activityList.append(row);
    });
  } catch (error) {
    activityList.innerHTML = `<p class="empty-state">${error.message}</p>`;
  }
}

function showBackup(wallet) {
  if (!wallet.mnemonic?.phrase) return;
  pendingMnemonic = wallet.mnemonic.phrase;
  backupPhrase.replaceChildren();
  pendingMnemonic.split(" ").forEach((word, index) => {
    const item = document.createElement("span");
    item.className = "backup-word";
    item.textContent = `${index + 1}. ${word}`;
    backupPhrase.append(item);
  });
  backupConfirmation.checked = false;
  backupError.textContent = "";
  finishCreate.disabled = true;
  backupDialog.showModal();
}

document.querySelector("#create-wallet").addEventListener("click", () => openPasswordDialog("create"));
document.querySelector("#import-wallet").addEventListener("click", () => recoveryDialog.showModal());
unlockExisting.addEventListener("click", () => openPasswordDialog("unlock"));
document.querySelector("#close-password").addEventListener("click", () => passwordDialog.close());
document.querySelector("#close-recovery").addEventListener("click", () => recoveryDialog.close());
document.querySelector("#close-send").addEventListener("click", () => sendDialog.close());

passwordForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  passwordError.textContent = "";
  const password = passwordInput.value;
  if (password.length < 12) {
    passwordError.textContent = "Use at least 12 characters.";
    return;
  }
  if (passwordAction !== "unlock" && password !== passwordConfirm.value) {
    passwordError.textContent = "The passwords do not match.";
    return;
  }

  try {
    if (passwordAction === "unlock") {
      const saved = await readSavedWallet();
      if (!saved) throw new Error("No saved wallet was found.");
      const wallet = await Wallet.fromEncryptedJson(saved.encryptedJson, password);
      passwordDialog.close();
      showWallet(wallet);
      return;
    }

    const wallet = pendingWallet || HDNodeWallet.createRandom();
    pendingWallet = wallet;
    await encryptAndSave(wallet, password);
    passwordDialog.close();
    showBackup(wallet);
  } catch (error) {
    passwordError.textContent = error.shortMessage || error.message || "Could not secure the wallet.";
  }
});

recoveryForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  recoveryError.textContent = "";
  try {
    const phrase = recoveryPhrase.value.trim().replace(/\s+/g, " ");
    const wallet = HDNodeWallet.fromPhrase(phrase);
    pendingWallet = wallet;
    pendingMnemonic = phrase;
    recoveryDialog.close();
    openPasswordDialog("create");
  } catch (error) {
    recoveryError.textContent = error.shortMessage || error.message || "That recovery phrase is invalid.";
  }
});

backupConfirmation.addEventListener("change", () => {
  finishCreate.disabled = !backupConfirmation.checked;
});

finishCreate.addEventListener("click", () => {
  if (!backupConfirmation.checked || !pendingWallet) return;
  pendingMnemonic = null;
  backupDialog.close();
  showWallet(pendingWallet);
});

document.querySelector("#lock-wallet").addEventListener("click", () => {
  unlockedWallet = null;
  savedAddress = null;
  walletView.hidden = true;
  setupView.hidden = false;
  unlockExisting.hidden = false;
  setStatus("Wallet locked. Unlock it to resume.");
});

document.querySelector("#refresh-wallet").addEventListener("click", () => void refreshWallet());
document.querySelector("#refresh-history").addEventListener("click", () => void refreshHistory());
document.querySelector("#receive-action").addEventListener("click", () => document.querySelector("#receive").scrollIntoView());
document.querySelector("#copy-address").addEventListener("click", async () => {
  if (!savedAddress) return;
  await navigator.clipboard.writeText(savedAddress);
  walletStatus.textContent = "Address copied.";
});

document.querySelector("#send-action").addEventListener("click", () => {
  sendForm.reset();
  sendSummary.hidden = true;
  sendEstimate = null;
  confirmSend.disabled = true;
  sendError.textContent = "";
  sendDialog.showModal();
});

async function estimateSend() {
  sendError.textContent = "";
  sendEstimate = null;
  confirmSend.disabled = true;
  let recipient;
  try {
    recipient = getAddress(sendRecipient.value.trim());
  } catch {
    sendError.textContent = "Enter a valid Ethereum address.";
    return;
  }
  if (!isAddress(recipient)) {
    sendError.textContent = "Enter a valid Ethereum address.";
    return;
  }
  let amount;
  try {
    amount = parseEther(sendAmount.value);
  } catch {
    sendError.textContent = "Enter a valid ETH amount.";
    return;
  }
  if (amount <= 0n) {
    sendError.textContent = "The amount must be greater than zero.";
    return;
  }

  try {
    walletStatus.textContent = "Estimating Sepolia network fee...";
    const provider = await getProvider();
    const balance = await provider.getBalance(unlockedWallet.address);
    if (amount >= balance) {
      sendError.textContent = "The amount leaves nothing for network fees. Try a smaller amount.";
      return;
    }
    const gasLimit = await provider.estimateGas({ from: unlockedWallet.address, to: recipient, value: amount });
    const feeData = await provider.getFeeData();
    const gasPrice = feeData.maxFeePerGas || feeData.gasPrice || 0n;
    const fee = gasLimit * gasPrice;
    if (amount + fee > balance) {
      sendError.textContent = "This transfer and its estimated fee exceed the available balance.";
      return;
    }
    sendEstimate = { recipient, amount, gasLimit, gasPrice };
    sendSummary.hidden = false;
    sendSummary.innerHTML = `<strong>Recipient:</strong> ${recipient}<br><strong>Amount:</strong> ${formatEther(amount)} ETH<br><strong>Estimated fee:</strong> ${formatEther(fee)} ETH<br><strong>Total:</strong> ${formatEther(amount + fee)} ETH`;
    confirmSend.disabled = false;
  } catch (error) {
    sendError.textContent = `Fee estimation failed: ${error.shortMessage || error.message}`;
  }
}

document.querySelector("#estimate-send").addEventListener("click", () => void estimateSend());

sendForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!sendEstimate || !unlockedWallet) return;
  confirmSend.disabled = true;
  sendError.textContent = "";
  try {
    const provider = await getProvider();
    const signer = unlockedWallet.connect(provider);
    const transaction = await signer.sendTransaction({
      to: sendEstimate.recipient,
      value: sendEstimate.amount,
      gasLimit: sendEstimate.gasLimit,
      maxFeePerGas: sendEstimate.gasPrice
    });
    sendDialog.close();
    walletStatus.textContent = `Transaction submitted: ${transaction.hash}`;
    await transaction.wait(1);
    walletStatus.textContent = `Confirmed: ${transaction.hash}`;
    await refreshWallet();
    await refreshHistory();
  } catch (error) {
    sendError.textContent = error.shortMessage || error.message || "The transaction could not be sent.";
    confirmSend.disabled = false;
  }
});

async function initialise() {
  try {
    const saved = await readSavedWallet();
    if (saved?.address) {
      savedAddress = saved.address;
      unlockExisting.hidden = false;
      setStatus("An encrypted wallet is saved on this device.");
    } else {
      setStatus("No wallet saved on this device.");
    }
  } catch (error) {
    setStatus("Browser storage is unavailable.", true);
  }
}

initialise();
