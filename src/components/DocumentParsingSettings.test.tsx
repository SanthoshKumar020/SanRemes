import { Children, createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { ConfigStatus } from "@/state/store";
import { DocumentParsingSettings } from "./DocumentParsingSettings";
import { Switch } from "./SettingsPrimitives";

const fixture = vi.hoisted(() => ({
  config: null as ConfigStatus | null,
  api: vi.fn(),
  dispatch: vi.fn(),
}));

vi.mock("@/state/store", () => ({ api: fixture.api }));
vi.mock("@/state/store-select", () => ({
  sameFields: (a: unknown, b: unknown) => a === b,
  useStoreSelector: (selector: (s: { config: ConfigStatus | null }) => unknown) => selector({ config: fixture.config }),
  useStoreDispatch: () => fixture.dispatch,
}));
vi.mock("@/lib/i18n", () => ({ t: (key: string) => key }));

type Node = ReactElement<Record<string, unknown> & { children?: ReactNode }>;

function nodes(value: ReactNode): Node[] {
  return Children.toArray(value).flatMap((child) => {
    if (!isValidElement(child)) return [];
    const node = child as Node;
    return [node, ...nodes(node.props.children)];
  });
}

function render() {
  let tree: ReactNode = null;
  function Capture() {
    tree = DocumentParsingSettings();
    return tree;
  }
  const html = renderToStaticMarkup(createElement(Capture));
  return { html, switches: nodes(tree).filter((node) => node.type === Switch) };
}

const parsing = (overrides: Partial<NonNullable<ConfigStatus["documentParsing"]>> = {}): ConfigStatus["documentParsing"] => ({
  enabled: false,
  ocriaAccepted: false,
  ocriaInstalled: false,
  ...overrides,
});

const baseConfig = (): ConfigStatus => ({
  composio: { configured: false },
  box: { configured: false },
  vps: { configured: false, sshAlias: "" },
  rooms: { turnTimeoutMinutes: 5 },
  localVm: { mode: "shared", maxInstances: 1 },
});

describe("DocumentParsingSettings", () => {
  it("renders nothing when the server has no document-parsing status", () => {
    fixture.config = baseConfig();
    expect(render().html).toBe("");
  });

  it("shows the toggle, and the licence block only while enabled", () => {
    fixture.config = { ...baseConfig(), documentParsing: parsing() };
    const { html, switches } = render();
    expect(switches).toHaveLength(1);
    expect(switches[0]!.props.checked).toBe(false);
    expect(html).toContain("settings.documentParsing.title");
    expect(html).not.toContain("settings.documentParsing.ocriaTitle");
    fixture.config = { ...fixture.config, documentParsing: parsing({ enabled: true }) };
    const enabled = render();
    expect(enabled.html).toContain("settings.documentParsing.ocriaTitle");
    expect(enabled.html).toContain("settings.documentParsing.download");
    expect(enabled.html).toContain("settings.documentParsing.notInstalled");
  });

  it("shows the installed version and a remove button once the models are present", () => {
    fixture.config = { ...baseConfig(), documentParsing: parsing({ enabled: true, ocriaAccepted: true, ocriaInstalled: true, ocriaVersion: "1.0.1", ocriaSizeBytes: 60_000_000 }) };
    const { html } = render();
    expect(html).toContain("settings.documentParsing.remove");
    expect(html).toContain("settings.documentParsing.installed");
  });

  it("saves the toggle through the config endpoint", async () => {
    fixture.config = { ...baseConfig(), documentParsing: parsing() };
    fixture.api.mockResolvedValue({ ...fixture.config, documentParsing: parsing({ enabled: true }) });
    const { switches } = render();
    await (switches[0]!.props.onClick as () => Promise<void>)();
    expect(fixture.api).toHaveBeenCalledWith("/api/config", {
      method: "PUT",
      body: JSON.stringify({ documentParsing: { liteparse: true } }),
    });
    expect(fixture.dispatch).toHaveBeenCalled();
  });
});
