"""Exercise the actual HTTP client against a local Keenetic-like server."""
from __future__ import annotations

import asyncio
import importlib.util
import unittest
from pathlib import Path

import aiohttp
from aiohttp import web
from aiohttp.test_utils import TestServer

SPEC = importlib.util.spec_from_file_location(
    "keenetic_api",
    Path(__file__).resolve().parents[1] / "custom_components/keenetic_hero_4g/api.py",
)
assert SPEC is not None and SPEC.loader is not None
api = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(api)


class AuthenticationTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.logins = 0
        self.challenges = 0
        self.valid = None
        self.reject_all = False
        app = web.Application()
        app.router.add_get("/auth", self.challenge)
        app.router.add_post("/auth", self.login)
        app.router.add_route("*", "/rci/{path:.*}", self.rci)
        self.server = TestServer(app)
        await self.server.start_server()
        self.addAsyncCleanup(self.server.close)
        self.session = aiohttp.ClientSession(cookie_jar=aiohttp.DummyCookieJar())
        self.addAsyncCleanup(self.session.close)
        self.client = api.KeeneticRCIClient(
            self.session, str(self.server.make_url("/")), "test", "test"
        )

    async def challenge(self, request):
        self.challenges += 1
        await asyncio.sleep(0.02)
        return web.Response(status=401, headers={
            "X-NDM-Realm": "test", "X-NDM-Challenge": "challenge"
        })

    async def login(self, request):
        self.logins += 1
        self.valid = str(self.logins)
        response = web.Response()
        response.set_cookie("session", self.valid)
        return response

    async def rci(self, request):
        if self.reject_all or self.valid is None or request.cookies.get("session") != self.valid:
            # Late failures must not invalidate the newly authenticated session.
            await asyncio.sleep(0.04 if request.method == "DELETE" else 0)
            response = web.Response(status=401)
            response.set_cookie("session", "expired")
            return response
        return web.json_response({"method": request.method})

    async def test_parallel_startup_uses_one_login(self):
        results = await asyncio.gather(*[
            self.client.async_get_json(f"/rci/{i}") for i in range(7)
        ])
        self.assertEqual(results, [{"method": "GET"}] * 7)
        self.assertEqual((self.challenges, self.logins), (1, 1))

    async def test_concurrent_expiry_reuses_one_replacement_session(self):
        await self.client.async_get_json("/rci/start")
        self.valid = None
        results = await asyncio.gather(
            self.client.async_get_json("/rci/get"),
            self.client.async_post_json("/rci/post", {}),
            self.client.async_delete("/rci/delete"),
        )
        self.assertEqual(results, [{"method": "GET"}, {"method": "POST"}, None])
        self.assertEqual((self.challenges, self.logins), (2, 2))
        self.assertEqual(await self.client.async_get_json("/rci/check"), {"method": "GET"})
        self.assertEqual(self.logins, 2)

    async def test_repeated_rejection_is_bounded(self):
        self.reject_all = True
        with self.assertRaises(api.KeeneticAuthError):
            await self.client.async_get_json("/rci/get")
        self.assertEqual(self.logins, 2)


if __name__ == "__main__":
    unittest.main()
