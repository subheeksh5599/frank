import { SectionDot, SectionHeading, SectionImage } from "@/components/ui/SectionHeading";
import { REPORT_STEPS } from "@/lib/content";

/** 03 — how a report lands on chain. */
export function SigningSection() {
  return (
    <div className="relative pb-80 lg:pb-200 pt-40 px-24 overflow-x-clip">
      <SectionImage src="/assets/signing/section.webp" />
      <SectionHeading index={3}>How a report lands</SectionHeading>
      <SectionDot />
      <div className="text-neutral-loud text-titles-h3 text-center max-w-360 lg:max-w-[800px] mx-auto">
        {"You hand over one message, not your key, "}<br />{"and QoreChain checks it against what was signed."}
      </div>
      <div className="my-44 lg:my-64 flex flex-wrap justify-center gap-12 lg:gap-32 max-w-596 mx-auto">
        {REPORT_STEPS.map((step) => (
          <div className="text-neutral-loud text-body-large px-32 py-18 bg-neutral-faint-6 rounded-full" key={step}>
            {step}
          </div>
        ))}
      </div>
      <div className="text-neutral-loud text-titles-h3 text-center max-w-360 lg:max-w-[800px] mx-auto">
        {"A sealed report goes to the moderator's registered key, "}<br className="lg-max:hidden" />{"and the chain records only that it checked out."}<br /><br />{"No screenshots. No arguing."}
      </div>
    </div>
  );
}
