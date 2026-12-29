#!/usr/bin/env python3
"""Make the README's picture, picture.webp, from the page's sample: python3 switchboard/src/tools/picture.py
Needs Playwright with its Chromium, and Pillow. The sample's callers are random, so no two pictures match."""

import io
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

APP = Path(__file__).resolve().parents[2]

with sync_playwright() as playwright:
    browser = playwright.chromium.launch()
    page = browser.new_page(viewport={"width": 1280, "height": 860}, device_scale_factor=2)
    page.goto(f"file://{APP}/src/src/page.html?source=sample")
    page.locator(".on").first.wait_for()
    page.wait_for_timeout(1200)
    end = page.locator(".background .use").bounding_box()["y"]  # the counts say less than the board
    Image.open(io.BytesIO(page.screenshot(full_page=True, clip={"x": 0, "y": 0, "width": 1280, "height": end}))).convert("RGB").save(APP / "picture.webp", quality=82, method=6)
    browser.close()
