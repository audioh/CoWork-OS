import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const componentPath = fileURLToPath(new URL("../ConnectorSetupModal.tsx", import.meta.url));
const source = readFileSync(componentPath, "utf8");

describe("ConnectorSetupModal Microsoft 365 device-code flow", () => {
  it("starts device-code auth through the typed IPC API and schedules polling", () => {
    expect(source).toContain("window.electronAPI.startMs365DeviceCodeAuth({");
    expect(source).toContain("serverId,");
    expect(source).toContain("clientId: ms365ClientId,");
    expect(source).toContain("tenantId: ms365TenantId,");
    expect(source).toContain("ms365DeviceCodeActiveRef.current = true;");
    expect(source).toContain("scheduleMicrosoft365DeviceCodePoll(result.interval || 5);");
    expect(source).toContain("window.electronAPI.pollMs365DeviceCodeAuth({ serverId })");
  });

  it("updates success, pending, rate-limit, timeout, and terminal failure states from poll results", () => {
    expect(source).toContain('result.status === "authenticated"');
    expect(source).toContain('result.status === "pending"');
    expect(source).toContain('result.status === "rate_limited"');
    expect(source).toContain('result.status === "network_timeout"');
    expect(source).toContain("retryAfterSeconds");
    expect(source).toContain("status: result.status,");
    expect(source).toContain('message: result.message || "Microsoft 365 device-code setup stopped."');
    expect(source).toContain("await reconnectServer();");
    expect(source).toContain("onSaved();");
  });

  it("cancels active device-code setup through the typed IPC API on user cancel, close, and unmount", () => {
    expect(source).toContain("window.electronAPI.cancelMs365DeviceCodeAuth({ serverId })");
    expect(source).toContain("const closeModal = () => {");
    expect(source).toContain("onClick={closeModal}");
    expect(source).toContain("handleMicrosoft365DeviceCodeCancel");
    expect(source).toContain('status: "cancelled"');
    expect(source).toContain("return () => {");
  });

  it("does not keep the pre-poll false success callback or render raw internal token fields", () => {
    const startHandler = source.slice(
      source.indexOf("const handleMicrosoft365DeviceCode = async () => {"),
      source.indexOf("const scheduleMicrosoft365DeviceCodePoll"),
    );

    expect(startHandler).not.toContain("onSaved();");
    expect(source).not.toContain("device_code");
    expect(source).not.toContain("MS365_MCP_ACCESS_TOKEN");
    expect(source).not.toContain("MS365_MCP_REFRESH_TOKEN");
  });
});
