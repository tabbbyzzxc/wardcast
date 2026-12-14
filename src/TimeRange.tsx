import { Slider } from '@base-ui/react/slider';
import { Button } from '@/components/ui/button';
import { LANE, LAST_MINUTE, SEGMENTS, type Choice, type Minutes } from '@/lib/period';

const isSame = (a: Choice, b: Minutes) => a !== 'now' && a[0] === b[0] && a[1] === b[1];
const name = ([from, to]: Minutes) => (to === LAST_MINUTE ? `${from}+` : `${from}–${to}`);

type Props = {
  choice: Choice;
  /** What the slider shows. Moves by itself while the choice is "now". */
  minutes: Minutes;
  live: boolean;
  onChange: (choice: Choice) => void;
};

/** Picks a part of the game: buttons for the usual parts, and a slider under them for anything else. */
export default function TimeRange({ choice, minutes, live, onChange }: Props) {
  const button = (label: string, value: Choice, active: boolean) => (
    <Button size="sm" variant={active ? 'default' : 'outline'} aria-pressed={active} onClick={() => onChange(value)}>
      {label}
    </Button>
  );

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        {live && button('Now', 'now', choice === 'now')}
        {button('Lane 0–10', LANE, isSame(choice, LANE))}
        <p className="ml-auto text-sm tabular-nums opacity-70">Minutes {name(minutes)}</p>
      </div>
      <div className="mt-3 px-2">
        <div className="flex" role="group" aria-label="Part of the game">
          {SEGMENTS.map((segment) => (
            <div key={segment[0]} className="px-px" style={{ width: `${((segment[1] - segment[0]) / LAST_MINUTE) * 100}%` }}>
              <Button
                size="sm"
                variant={isSame(choice, segment) ? 'default' : 'outline'}
                aria-pressed={isSame(choice, segment)}
                onClick={() => onChange(segment)}
                className="w-full rounded-md px-0 text-xs tabular-nums"
              >
                {name(segment)}
              </Button>
            </div>
          ))}
        </div>
        <Slider.Root
          value={minutes}
          min={0}
          max={LAST_MINUTE}
          minStepsBetweenValues={1}
          thumbCollisionBehavior="none"
          onValueChange={(value) => onChange([value[0], value[1]])}
        >
          <Slider.Control className="flex h-8 touch-none items-center select-none">
            <Slider.Track className="h-1 w-full rounded-full bg-muted">
              <Slider.Indicator className="rounded-full bg-foreground" />
              {['From minute', 'To minute'].map((label, index) => (
                <Slider.Thumb
                  key={label}
                  index={index}
                  aria-label={label}
                  className="size-4 rounded-full border-2 border-background bg-foreground outline-ring has-focus-visible:outline-2"
                />
              ))}
            </Slider.Track>
          </Slider.Control>
        </Slider.Root>
      </div>
    </div>
  );
}
