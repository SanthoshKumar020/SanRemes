import type { SettingsPageId } from "../settings-index";
import {
  AboutSection, AdvancedSettingsSection, AiModelsSection, AppearanceSection, ComputersSection,
  ConnectedAppsSection, FeaturesSection, GeneralSection, PrivacyDataSection, ShortcutsSection,
  TeamDefaultsSection, VoiceSoundSection,
} from "./UnifiedSections";

const PAGES: Record<SettingsPageId, () => React.ReactNode> = {
  general: GeneralSection,
  appearance: AppearanceSection,
  "ai-models": AiModelsSection,
  "team-defaults": TeamDefaultsSection,
  computers: ComputersSection,
  "connected-apps": ConnectedAppsSection,
  "voice-sound": VoiceSoundSection,
  "privacy-data": PrivacyDataSection,
  features: FeaturesSection,
  shortcuts: ShortcutsSection,
  advanced: AdvancedSettingsSection,
  about: AboutSection,
};

export function SettingsPageBody({ page }: { page: SettingsPageId }) {
  const Page = PAGES[page];
  return <Page />;
}
