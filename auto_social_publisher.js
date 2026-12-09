name: Daily Social Product Publisher

on:
  schedule:
    # Runs once every 24 hours at 14:00 UTC (8:00 AM CST)
    - cron: "0 14 * * *"
  workflow_dispatch: # Allows manual 1-click runs from the GitHub Actions tab

permissions:
  contents: write

jobs:
  publish-new-products:
    runs-on: ubuntu-latest

    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up Node.js 20
        uses: actions/setup-node@v4
        with:
          node-version: "20"

      - name: Run auto_social_publisher.js
        env:
          STORE_RSS_URLS: ${{ secrets.STORE_RSS_URLS }}
          STORE_RSS_URL: ${{ secrets.STORE_RSS_URL }}
          OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}
          ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}
          META_PAGE_ID: ${{ secrets.META_PAGE_ID }}
          META_IG_USER_ID: ${{ secrets.META_IG_USER_ID }}
          META_ACCESS_TOKEN: ${{ secrets.META_ACCESS_TOKEN }}
          TIKTOK_ACCESS_TOKEN: ${{ secrets.TIKTOK_ACCESS_TOKEN }}
        run: node auto_social_publisher.js

      - name: Save social post history
        run: |
          if [ -f data/social_post_history.json ]; then
            git config user.name "github-actions[bot]"
            git config user.email "github-actions[bot]@users.noreply.github.com"
            git add -f data/social_post_history.json
            git diff --staged --quiet || git commit -m "chore: update social post history"
            git push
          fi
