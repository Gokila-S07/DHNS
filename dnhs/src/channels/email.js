function randomOutcome(successRate = 0.85) {
  return Math.random() < successRate;
}

function providerMessageId(channel) {
  return `${channel}_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
}

async function sendEmail({ body }) {
  const ok = randomOutcome(0.8);
  return {
    provider: "smtp-mock",
    ok,
    status: ok ? "delivered" : "failed",
    providerMessageId: providerMessageId("email"),
    error: ok ? null : "SMTP temporary failure",
    read: ok && body.toLowerCase().includes("action")
  };
}

module.exports = { sendEmail };
