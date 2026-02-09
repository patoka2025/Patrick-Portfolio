import React from "react";
import ReactDOM from "react-dom/client";
import "@/index.css";
import App from "@/App";

// Fix for lightweight-charts locale issue
// The library uses toLocaleString with the browser's locale which can be invalid (e.g., "en-US@posix")
const originalToLocaleString = Date.prototype.toLocaleString;
Date.prototype.toLocaleString = function(locale, options) {
  try {
    // If locale is invalid or contains @posix, use 'en-US'
    if (!locale || (typeof locale === 'string' && locale.includes('@'))) {
      locale = 'en-US';
    }
    return originalToLocaleString.call(this, locale, options);
  } catch (e) {
    // Fallback to ISO string if all else fails
    return this.toISOString().replace('T', ' ').substring(0, 19);
  }
};

const originalToLocaleDateString = Date.prototype.toLocaleDateString;
Date.prototype.toLocaleDateString = function(locale, options) {
  try {
    if (!locale || (typeof locale === 'string' && locale.includes('@'))) {
      locale = 'en-US';
    }
    return originalToLocaleDateString.call(this, locale, options);
  } catch (e) {
    return this.toISOString().substring(0, 10);
  }
};

const originalToLocaleTimeString = Date.prototype.toLocaleTimeString;
Date.prototype.toLocaleTimeString = function(locale, options) {
  try {
    if (!locale || (typeof locale === 'string' && locale.includes('@'))) {
      locale = 'en-US';
    }
    return originalToLocaleTimeString.call(this, locale, options);
  } catch (e) {
    return this.toISOString().substring(11, 19);
  }
};

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
