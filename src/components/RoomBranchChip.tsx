import { useEffect, useState } from "react";
import { GitBranch } from "lucide-react";

import { ensureRoomBranch, fetchRoomBranch, type RoomBranchInfo } from "@/lib/room-branch";
import { t } from "@/lib/i18n";

/** The branch a room works on, in plain words. Opening the room creates its branch when the room's
 * folder is a git repo; the branch is only a ref, never a checkout. */
export function RoomBranchChip({ groupId, repoDir }: { groupId: string; repoDir: string | null }) {
  const [info, setInfo] = useState<RoomBranchInfo | null>(null);
  useEffect(() => {
    let current = true;
    setInfo(null);
    const load = repoDir ? ensureRoomBranch(groupId, repoDir) : fetchRoomBranch(groupId);
    load.then((result) => {
      if (current) setInfo(result);
    }).catch(() => {
      if (current) setInfo({ branch: null, created: false, reason: "branch-failed" });
    });
    return () => {
      current = false;
    };
  }, [groupId, repoDir]);
  if (!info) return null;
  if (info.branch) {
    return (
      <span data-room-branch={info.branch} className="inline-flex items-center gap-1 text-[12px] leading-4 text-ink-secondary">
        <GitBranch size={12} aria-hidden="true" />
        {t("room.branch.on", { branch: info.branch })}
      </span>
    );
  }
  if (info.reason === "no-folder" || info.reason === "not-a-repo") {
    return <span className="text-[12px] leading-4 text-ink-tertiary">{t("room.branch.noRepo")}</span>;
  }
  return <span className="text-[12px] leading-4 text-ink-tertiary">{t("room.branch.failed")}</span>;
}
