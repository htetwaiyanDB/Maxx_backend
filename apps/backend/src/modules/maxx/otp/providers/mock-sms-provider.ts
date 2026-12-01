import type { Logger } from "@medusajs/framework/types"
import { renderOtpTerminalBlock, writeOtpEchoFile } from "./console-echo"
import type { SmsDeliveryResult, SmsMessage, SmsProvider } from "./types"

/**
 * Development/testing provider: it performs no network call, so no SMS is
 * charged, and writes the code to the application log instead. It is the only
 * place a plain code is ever written out, and `resolveSmsProvider()` refuses to
 * build it when `NODE_ENV=production`.
 */
export class MockSmsProvider implements SmsProvider {
  readonly name = "mock"

  constructor(private readonly logger: Logger) {}

  async send(message: SmsMessage): Promise<SmsDeliveryResult> {
    this.logger.info(renderOtpTerminalBlock(message, "[MOCK OTP]"))
    writeOtpEchoFile(message, "[MOCK OTP]")

    return { provider: this.name, message_id: null, channel: "sms" }
  }
}
