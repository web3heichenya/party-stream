# Privacy Policy for Party Stream

**Last Updated:** 2024-01-04

**Party Stream** ("we", "our", or "us") is committed to protecting your privacy. This Privacy Policy explains how our browser extension handles your information.

## 1. Data Collection and Usage

**We do not transmit any of your data to external servers.**

Party Stream is a client-side only extension. It functions entirely within your browser environment.

*   **Video Streams**: The core functionality involves capturing video streams from your active tabs (Bilibili, Douyu, Huya) and displaying them in a Picture-in-Picture window or transmitting them locally to another tab via WebRTC. This data stream remains within your local network/browser instance and is never recorded or sent to us or third parties.
*   **User Settings**: Preferences such as window position, size, and mute status are stored locally on your device using the `chrome.storage.local` API. This data never leaves your browser.

## 2. Permissions

We request the minimum permissions necessary for the extension to function:

*   **activeTab**: To detect the current streaming platform.
*   **Host Permissions**: To inject scripts into specific streaming sites (Bilibili, Douyu, Huya) for stream capturing.
*   **Scripting**: To render the UI overlay on the streaming page.

## 3. Third-Party Services

We do not use any third-party analytics, tracking, or advertising services.

## 4. Contact Us

If you have any questions about this Privacy Policy, please contact us at:
[Your Email Address]
