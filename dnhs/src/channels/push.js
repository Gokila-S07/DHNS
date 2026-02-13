function randomOutcome(successRate = 0.88) {
  return Math.random() < successRate;
}

function providerMessageId(channel) {
  return `${channel}_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
}

async function sendPush() {
  const ok = randomOutcome(0.88);
  return {
    provider: "push-mock",
    ok,
    status: ok ? "delivered" : "failed",
    providerMessageId: providerMessageId("push"),
    error: ok ? null : "Device token invalid",
    read: ok && Math.random() < 0.5
  };
}

module.exports = { sendPush };
