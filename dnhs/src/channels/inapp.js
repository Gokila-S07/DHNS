function providerMessageId(channel) {
  return `${channel}_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
}

async function sendInApp() {
  return {
    provider: "inapp-store",
    ok: true,
    status: "delivered",
    providerMessageId: providerMessageId("inapp"),
    error: null,
    read: Math.random() < 0.7
  };
}

module.exports = { sendInApp };
