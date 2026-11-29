import { SectionDot, SectionHeading, SectionImage } from "@/components/ui/SectionHeading";
import { RULE_ROWS } from "@/lib/content";
import { TitleEditor } from "./editor/TitleEditor";
import { RuleTile } from "./RuleTile";
import { VaultApp } from "./VaultApp";

/** 02 — the checks every report passes. */
export function RulesSection() {
  return (
    <div className="relative pt-40 lg:pt-58 px-8 pb-80 lg:pb-200 overflow-x-clip" id="rules">
      <SectionImage src="/assets/rules/section.webp" />
      <SectionHeading index={2}>Checks nobody can skip</SectionHeading>
      <SectionDot />
      <div className="text-neutral-loud text-titles-h3 text-center max-w-360 lg:max-w-[800px] mx-auto lg-max:mb-32">
        {"Every report passes "}<br className="lg:hidden" />{" the same checks, "}<br className="lg-max:hidden" />{"so an edited word, a dropped line or a stolen key "}
        <TitleEditor text="proves nothing." />
      </div>
      <div className="flex flex-wrap lg:gap-16 max-w-[1208px] mx-auto justify-center mb-24 lg:mb-44 rules-grid">
        {RULE_ROWS.map((row, rowIndex) => (
          <div className="contents" key={rowIndex}>
            <div className="contents">
              {row.map((id) => (
                <RuleTile id={id} key={id} mobileOnly={false} />
              ))}
              {row.map((id) => (
                <RuleTile id={id} key={`${id}-mobile`} mobileOnly />
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="text-body-regular text-neutral-faint-2 text-center mb-44 lg:mb-96">and more...</div>
      <div className="text-body-large text-neutral-loud text-center md-max:max-w-340 md-max:mx-auto">
        {"A screenshot of an encrypted chat "}<br />{"takes seconds to fake, "}<br className="md-max:hidden" />{"and nobody else can open the original."}
      </div>
      <div className="size-1 lg:size-2 bg-neutral-faint-2 my-8 lg:my-44 mx-auto" />
      <div className="text-body-large text-neutral-loud text-center mb-44 md-max:max-w-340 md-max:mx-auto">
        {"Messengers have made reports checkable since 2016. "}<br className="md-max:hidden" />{"Only the company's own server could check them."}
      </div>
      <VaultApp />
      <div className="text-body-large text-neutral-loud text-center mt-12 lg-max:max-w-340 lg-max:mx-auto">
        {"Frank opens and checks in your browser, "}<br className="lg-max:hidden" />{"and a QoreChain contract checks the report with pqcVerify."}<br /><br />{"No support ticket. No company in the middle."}
      </div>
    </div>
  );
}
