function randomOutcome(successRate = 0.92) {
  return Math.random() < successRate;
}

function providerMessageId(channel) {
  return `${channel}_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
}

async function sendSms() {
  const ok = randomOutcome(0.9);
  return {
    provider: "sms-gateway-mock",
    ok,
    status: ok ? "delivered" : "failed",
    providerMessageId: providerMessageId("sms"),
    error: ok ? null : "Carrier route unavailable",
    read: false
  };
}

module.exports = { sendSms };
