import Image from "next/image";
import { Button } from "@/components/ui/Button";
import { CONSOLE_URL } from "@/lib/content";
import { IntroCanvas } from "./IntroCanvas";

/** 01 — what Frank is. */
export function IntroSection() {
  return (
    <div className="relative pt-224 px-32 pb-72 lg:pb-192 -mt-864 md:-mt-764 lg:-mt-620 z-[10]">
      <IntroCanvas />
      <div className="text-titles-h2 max-w-380 lg:max-w-800 mx-auto mb-24 lg:mb-56">
        <div className="text-[12px]/[12px] font-mono size-32 flex-center -mt-32 -ml-32 text-neutral-faint-3">{"0"}{1}</div>{"Frank is a receipt "}<br className="lg:hidden" />{" for sealed messages "}<br />{" "}<div className="contents text-neutral-muted">{"that nobody can bend, "}<br className="lg:hidden" />{" not the sender and not you."}</div>
      </div>
      <div className="flex gap-16 max-w-380 lg:max-w-[1004px] mx-auto mb-24 lg:mb-56">
        <div className="w-188 h-232 intro-dither relative lg-max:hidden opacity-0 translate-y-16 blur-[4px] transition-all duration-[650ms]">
          <Image alt="Frank" height={232} src="/assets/intro/logo.avif" width={188} />
        </div>
        <div className="flex-1 text-body-x-large">
          <div className="mb-24 lg:mb-40">
            {"Alice seals a message to Bob with ML-KEM-1024. "}<br className="lg:hidden" />{" Only Bob can read it. "}<br className="lg:hidden" />{"If it turns out to be a threat, "}<br />{"Bob can show a QoreChain contract the exact words. "}<br className="lg:hidden" />{" "}<div className="contents text-neutral-muted">{"His key stays secret and "}<br className="lg:hidden" />{" his other messages stay sealed."}</div>
          </div>
          <div>
            {"Change one word and the contract refuses it. "}<br />{"Drop a line from the thread and it refuses that too. "}<br className="lg-max:hidden" /><div className="contents text-neutral-muted">{"Once the window closes, "}<br className="lg:hidden" />{" old messages prove nothing."}</div>
          </div>
        </div>
      </div>
      <div className="text-body-x-large max-w-380 lg:max-w-800 mx-auto">
        {"Like a registered letter, "}<br className="lg:hidden" />{" the goal is simple: make a sealed message checkable, "}<br /><div className="text-neutral-muted contents">{"shrinking what a screenshot can fake "}<br className="lg:hidden" />{" from "}<div className="text-gradient inline-block" style={{ background: "linear-gradient(180deg, #1B1B1B 23.44%, #929292 57.81%, #1B1B1B 57.81%, #626262 71.69%, #939393 85.94%)" }}>{"everything"}</div>{" to "}<div className="text-gradient inline-block" style={{ background: "linear-gradient(180deg, #8E6A43 27.11%, #D2AF84 42.71%, #CAB098 58.31%, #9F714B 58.31%, #C49C75 74.47%, #B2834F 90.63%)" }}>{"nothing"}</div>{"."}</div>
      </div>
      <div className="try-cta">
        <a className="contents" href={CONSOLE_URL}>
          <Button size="large">{"Try it in your browser"}</Button>
        </a>
      </div>
    </div>
  );
}
