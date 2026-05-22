// background.js
chrome.runtime.onInstalled.addListener(() => {
  console.log("MirrorBreaker Extension installed.");
});

// Optionally preload models or scripts here if using an Offscreen document
// For now, the content script handles the execution logic.
