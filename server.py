#!/usr/bin/env python3
"""Lightweight multi-page dev server supporting clean routes for RIXOS Web."""
import http.server
import os
import socketserver

ROOT = os.path.dirname(os.path.abspath(__file__))
ROUTES = {
    "/": "index.html",
    "/ecosystem": "ecosystem.html",
    "/business-plan": "business-plan.html",
    "/about": "about.html",
    "/contact": "contact.html",
    "/login": "login.html",
    "/member": "member.html",
    "/admin": "admin.html",
}


class RixosHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def do_GET(self):
        clean_path = self.path.split("?", 1)[0].split("#", 1)[0]
        if clean_path in ROUTES:
            target = os.path.join(ROOT, ROUTES[clean_path])
            if os.path.exists(target):
                self.path = "/" + ROUTES[clean_path]
        return super().do_GET()


if __name__ == "__main__":
    http.server.ThreadingHTTPServer.allow_reuse_address = True
    with http.server.ThreadingHTTPServer(("", 8080), RixosHandler) as httpd:
        print("Serving RIXOS Multi-Page Web on http://localhost:8080/")
        httpd.serve_forever()
