#!/usr/bin/env python3
"""Make the README's picture, board.webp, from the page's sample: python3 switchboard/tools/picture.py
Needs Playwright with its Chromium, and Pillow. The sample's callers are random, so no two pictures match."""

import io
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

APP = Path(__file__).resolve().parents[1]

with sync_playwright() as playwright:
    browser = playwright.chromium.launch()
    page = browser.new_page(viewport={"width": 1280, "height": 860}, device_scale_factor=2)
    page.goto(f"file://{APP}/deploy/page.html?source=sample")
    page.locator(".on").first.wait_for()
    page.wait_for_timeout(1200)
    Image.open(io.BytesIO(page.screenshot(full_page=True))).convert("RGB").save(APP / "board.webp", quality=82, method=6)
    browser.close()
