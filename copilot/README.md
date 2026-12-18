# Browse AI for GitHub Copilot

Official [Browse AI](https://www.browse.ai) plugin for GitHub Copilot. It gives Copilot the Browse AI MCP server (`https://mcp.browse.ai/mcp`), to read your workspace, train and fix robots, run them once or in bulk, set up monitors that report page changes, and export what was captured.

The first time Copilot uses the MCP server, it opens your browser so you can sign in to Browse AI and authorize access. There is no API key to copy.

## What you can ask for

- "Build a robot that extracts every product name, price and URL from this category page."
- "Monitor this pricing page every morning and tell me what changed."
- "Run my job-listings robot on these 200 URLs and export the results as CSV."

## What it can change

Reading your workspace changes nothing and costs nothing. Running robots, bulk runs, monitors and workflows spend your workspace's credits, and exports send data to a download link or to an integration already connected to the robot. Deleting monitors, scheduled exports, workflows and formula columns cannot be undone. The MCP server tells Copilot to say what each change did and what it cost, and to ask you first when a request is unclear or would cost more than you are likely to expect.

## What Copilot sends Browse AI

Each tool call includes a one-sentence reason and the AI model's name, never your messages. Browse AI stores them with each change, so your team can see why an agent changed your workspace. Copilot may also send a short report when a tool fails or is missing something.

## Help

- Documentation and support: https://help.browse.ai
- Source and issues: https://github.com/BrowseAI-Official/BrowseAI-Plugin
- Privacy policy: https://www.browse.ai/legal/privacy
- Terms of service: https://www.browse.ai/legal/terms

[MIT](https://github.com/BrowseAI-Official/BrowseAI-Plugin/blob/main/LICENSE)
