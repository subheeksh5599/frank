import { Button } from "@/components/ui/Button";
import { SectionDot, SectionHeading } from "@/components/ui/SectionHeading";
import { CONSOLE_URL, REPO_URL } from "@/lib/content";
import { StoreBadges } from "./StoreBadges";

/** 07 — use it: the console runs the whole protocol in the browser. */
export function DownloadSection() {
  return (
    <div className="pt-64 lg:pt-180 pb-80 lg:pb-204 px-24" id="download">
      <SectionHeading index={7}>Use Frank</SectionHeading>
      <SectionDot />
      <div className="text-neutral-loud text-titles-h3 text-center max-w-360 lg:max-w-[800px] mx-auto mb-44 lg:mb-64">
        {"Frank runs in your browser. "}<br className="lg-max:hidden" />{"Make keys, seal a message, "}<br className="lg-max:hidden" />{"then try to bend the report."}
      </div>
      <div className="flex-center flex-col gap-16">
        <a className="contents" href={CONSOLE_URL}>
          <Button size="large">Open the console</Button>
        </a>
        <StoreBadges />
        <a className="text-body-x-small text-neutral-faint underline underline-offset-2 hover:text-neutral-loud" href={REPO_URL}>
          Read the code on GitHub
        </a>
      </div>
    </div>
  );
}
