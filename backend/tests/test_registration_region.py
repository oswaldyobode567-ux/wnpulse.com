from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest
from mongomock_motor import AsyncMongoMockClient
import registration_region


def request(ip, **headers):
    return SimpleNamespace(client=SimpleNamespace(host=ip), headers=headers)


@pytest.mark.parametrize("ip,expected", [
    ("41.74.0.0",True), ("41.74.15.255",True), ("::ffff:41.74.0.2",True),
    ("2001:470:508e::2",True), ("8.8.8.8",False), ("2a00:1450:4001::1",False),
    ("127.0.0.1",False), ("unknown",False)])
def test_country_lookup(ip,expected):
    assert registration_region.requires_whatsapp(request(ip)) is expected


def test_relay_uses_last_forwarded_address_only_on_railway(monkeypatch):
    proxy=request("127.0.0.1",**{"x-forwarded-for":"8.8.8.8, 41.74.0.2"})
    monkeypatch.delenv("RAILWAY_ENVIRONMENT_ID",raising=False)
    assert not registration_region.requires_whatsapp(proxy)
    monkeypatch.setenv("RAILWAY_ENVIRONMENT_ID","production")
    assert registration_region.requires_whatsapp(proxy)


@pytest.mark.asyncio
async def test_whatsapp_is_not_marketing_permission():
    import server
    db=AsyncMongoMockClient().test
    africa=request("41.74.0.2")
    other=request("8.8.8.8")
    fields=dict(password="testOnly_93-419",age_confirmed=True,full_name="Demo")
    def signup(name, **kwargs):
        return server.RegisterPayload(email=name+"@example.org",**fields,**kwargs)
    with patch.object(server,"db",db), patch.object(server,"_consume_security_limit",AsyncMock()), \
         patch.object(server,"_register_auth_session",AsyncMock()), patch.object(server,"send_welcome_email",AsyncMock()), \
         patch.object(server,"password_work",AsyncMock(return_value="fixture")):
        for missing in (None,"   ","--()","bad"):
            with pytest.raises(server.HTTPException) as error:
                await server.register(signup("missing",whatsapp_number=missing),africa)
            assert error.value.status_code==400
        assert await db.users.count_documents({})==0
        europe=await server.register(signup("outside"),other)
        assert not europe["user"]["whatsapp_number"]
        local=await server.register(signup("local",whatsapp_number="+225 07 00 00 00 00"),africa)
        assert local["user"]["whatsapp_number"]=="+2250700000000"
        assert not local["user"]["whatsapp_marketing_opt_in"]
        assert local["user"]["whatsapp_followup_status"]=="do_not_contact"
        assert await db.users.count_documents(server._admin_whatsapp_query("", "authorized"))==0
        flow=dict(signup=True,age_confirmed=True,whatsapp_number="+2290160000000",
                  whatsapp_marketing_opt_in=True,whatsapp_consent_version="winpulse-whatsapp-2026-12-30")
        social=await server._social_session(dict(provider="google",sub="demo",email="social@example.org"),flow,africa)
        assert social["user"]["whatsapp_opt_in_at"]
        assert social["user"]["whatsapp_consent_version"]=="winpulse-whatsapp-2026-12-30"
        assert await db.users.count_documents(server._admin_whatsapp_query("", "authorized"))==1
