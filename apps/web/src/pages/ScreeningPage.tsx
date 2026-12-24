import { currentSource } from '@/lib/analytics';
import { publicApi, ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { ArrowLeft, Phone } from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

const CRISIS_BLOCK_LINES = [
  { label: 'If you or your baby are in immediate danger, call 911.', href: 'tel:911', icon: <Phone className="h-5 w-5 shrink-0 mt-0.5" /> },
  { label: '988 — Suicide & Crisis Lifeline (call or text, 24/7)', href: 'tel:988', icon: undefined },
  { label: 'Text HOME to 741741 — Crisis Text Line', href: 'sms:741741', icon: undefined },
  { label: '1-800-944-4773 — Postpartum Support International (free, confidential)', href: 'tel:18009444773', icon: undefined },
] as const;

const Q1_OPTIONS = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
  { value: 'prefer_not_to_say', label: "Prefer not to say" },
];

const Q6_OPTIONS = [
  { value: 'iphone', label: 'iPhone' },
  { value: 'android', label: 'Android' },
  { value: 'other', label: 'Other or not sure' },
  { value: 'none', label: "I don't have a smartphone" },
];

const PHQ_SCALE = [
  { value: 0, label: 'Not at all' },
  { value: 1, label: 'Several days' },
  { value: 2, label: 'More than half the days' },
  { value: 3, label: 'Nearly every day' },
];

type Screen =
  | 'consent'
  | 'q1'
  | 'q2'
  | 'q2b'
  | 'q3'
  | 'q4'
  | 'q5'
  | 'q6'
  | 'q8'
  | 'q9'
  | 'q10'
  | 'q11'
  | 'q11a'
  | 'q11b'
  | 'q12'
  | 'q13'
  | 'q14'
  | 'q15'
  | 'q16'
  | 'q17'
  | 'q18'
  | 'q19'
  | 'q20'
  | 'q21'
  | 'q22'
  | 'q22b'
  | 'close-eligible'
  | 'close-elevated'
  | 'close-carefirst'
  | 'close-ineligible'
  | 'close-manual-review'
  | 'close-polite'
  | 'close-quota';

interface ScreeningState {
  q01?: boolean;
  q1?: 'yes' | 'no' | 'prefer_not_to_say';
  q2?: number | 'not_sure' | null;
  q2b?: string | null;
  q3?: string;
  q4?: string;
  q5?: number | null;
  q6?: string;
  q8?: number | null;
  q9?: number | null;
  q10?: number | null;
  q11?: number | null;
  q11a?: 'yes' | 'no';
  q11b?: number | null;
  q12?: number | null;
  q13?: string[];
  q14?: string[];
  q15?: 'yes' | 'no' | 'prefer_not_to_say';
  q16?: string[];
  q17?: string;
  q18?: string;
  q19?: string;
  q20?: string[];
  q21?: string;
  q22?: { firstName?: string; email?: string; phone?: string };
  q22b?: 'yes' | 'no';
}

function hardIneligible(state: ScreeningState): boolean {
  if (state.q1 === 'no') return true;
  if (typeof state.q2 === 'number' && state.q2 > 12) return true;
  if (state.q5 !== null && state.q5 !== undefined && (state.q5 < 18 || state.q5 > 45)) return true;
  if (state.q6 === 'other' || state.q6 === 'none') return true;
  return false;
}

export function ScreeningPage() {
  const navigate = useNavigate();
  const [screen, setScreen] = useState<Screen>('consent');
  const [state, setState] = useState<ScreeningState>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastDisqualifyReason, setLastDisqualifyReason] = useState<string | null>(null);
  const sourceRef = useRef(currentSource());

  const phq2 = useMemo(() => (state.q8 ?? 0) + (state.q9 ?? 0), [state.q8, state.q9]);
  const gad2 = useMemo(() => (state.q10 ?? 0) + (state.q11 ?? 0), [state.q10, state.q11]);
  const elevated = phq2 >= 3 || gad2 >= 3;

  const setField = useCallback(<K extends keyof ScreeningState>(key: K, value: unknown) => {
    setState((prev) => ({ ...prev, [key]: value as ScreeningState[K] }));
  }, []);

  const advance = useCallback(() => {
    if (hardIneligible(state)) {
      setScreen('q22b');
      return;
    }
    const next = (() => {
      switch (screen) {
        case 'consent': return 'q1';
        case 'q1': return 'q2';
        case 'q2': return 'q2b';
        case 'q2b': return 'q3';
        case 'q3': return 'q4';
        case 'q4': return 'q5';
        case 'q5': return 'q6';
        case 'q6': return 'q8';
        case 'q8': return 'q9';
        case 'q9': return 'q10';
        case 'q10': return 'q11';
        case 'q11': return elevated ? 'q11a' : 'q12';
        case 'q11a': return 'q11b';
        case 'q11b': return 'q12';
        case 'q12': return 'q13';
        case 'q13': return 'q14';
        case 'q14': return 'q15';
        case 'q15': return 'q16';
        case 'q16': return 'q17';
        case 'q17': return 'q18';
        case 'q18': return 'q19';
        case 'q19': return 'q20';
        case 'q20': return 'q21';
        case 'q21': return 'q22';
        case 'q22': return 'q22b';
        default: return screen;
      }
    })();
    setScreen(next);
  }, [screen, state, elevated]);

  const renderCrisisBlock = () => (
    <section className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-4 shadow-sm" role="region" aria-label="Crisis resources">
      <p className="text-xs font-semibold uppercase tracking-wider text-rose-600 mb-2">Free support, anytime</p>
      <div className="space-y-2">
        {CRISIS_BLOCK_LINES.map((line, i) => (
          <a key={i} href={line.href} className="flex items-start gap-3 rounded-lg border border-rose-100 bg-white px-4 py-3 text-sm text-rose-900 hover:bg-rose-100">
            {line.icon}
            <span className="leading-snug">{line.label}</span>
          </a>
        ))}
        <p className="mt-2 text-[11px] text-rose-500">
          These resources are free, confidential, and available 24/7. You are not alone.
        </p>
      </div>
    </section>
  );

  const renderFooter = () => (
    <div className="mt-6 flex items-center justify-between gap-3 text-xs text-muted-foreground">
      <span>Firstweeks research screener — your answers stay private</span>
    </div>
  );

  const withFooter = (content: JSX.Element) => (
    <>
      {content}
      {renderFooter()}
    </>
  );

  const singleSelect = ({
    id,
    title,
    options,
    value,
    onSelect,
    helper,
    onNext,
    skipIf,
  }: {
    id: string;
    title: string;
    options: { value: string; label: string }[];
    value: string | null;
    onSelect: (v: string) => void;
    helper?: string;
    onNext?: () => void;
    skipIf?: boolean;
  }) => {
    if (skipIf) return null;
    return withFooter(
      <Card className="max-w-xl mx-auto">
        <CardHeader>
          <CardTitle className="text-xl">{title}</CardTitle>
          {helper && <CardDescription className="mt-2 text-sm">{helper}</CardDescription>}
        </CardHeader>
        <CardContent className="space-y-3">
          <RadioGroup value={value ?? undefined} onValueChange={onSelect}>
            {options.map((o) => (
          <RadioGroupItem key={o.value} value={o.value} aria-label={o.label} className="touch-target w-full justify-between">
            <span className="text-sm">{o.label}</span>
          </RadioGroupItem>
            ))}
          </RadioGroup>
        </CardContent>
        <CardFooter className="pt-4 flex items-center justify-between">
          <Button type="button" variant="outline" onClick={() => navigate('/')} className="w-[40%]">
            Exit
          </Button>
          <Button type="button" disabled={!value || submitting} onClick={onNext ?? advance} className="w-[55%]">
            {submitting ? '…' : 'Continue'}
          </Button>
        </CardFooter>
      </Card>
    );
  };

  const consentScreen = withFooter(
    <Card className="max-w-xl mx-auto">
      <CardHeader>
        <CardTitle className="text-2xl">Firstweeks research study screener</CardTitle>
        <CardDescription className="mt-2 text-sm leading-relaxed">
          Thanks for your interest in the Firstweeks research study. This survey takes about 5 minutes.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <ul className="list-disc pl-5 space-y-1 text-sm">
          <li>This is design research, not medical care.</li>
          <li>
            Your answers are stored separately from your waitlist profile and <strong>never used for marketing</strong>.
          </li>
          <li>You can skip any question or stop any time.</li>
          <li>
            Completing this survey means you agree we may contact you <strong>about this research study only</strong>.
          </li>
        </ul>
        <div className="flex items-start gap-3 pt-2">
          <Checkbox id="q01" checked={state.q01 === true} onCheckedChange={(checked) => setField('q01', checked)} />
          <Label htmlFor="q01" className="text-sm leading-snug">
            I understand the above and agree to be contacted about this research study.
          </Label>
        </div>
      </CardContent>
      <CardFooter className="pt-4">
        <Button type="button" disabled={!state.q01 || submitting} onClick={() => setScreen('q1')} className="w-full">
          {submitting ? 'Loading…' : 'Continue'}
        </Button>
      </CardFooter>
    </Card>
  );

  const q1Screen = () => (
    singleSelect({
      id: 'q1',
      title: 'Is this your first baby?',
      helper: 'Include babies born sleeping, surrogacy, and adoption if this is your first time mothering a newborn.',
      options: Q1_OPTIONS,
      value: state.q1 ?? null,
      onSelect: (v) => {
        setField('q1', v);
        if (v === 'no') setScreen('q22b');
        else advance();
      },
    })
  );

  const q2Screen = () => {
    const q2 = state.q2;
    const isNotSure = q2 === 'not_sure';
    const isNumber = typeof q2 === 'number';
    const invalid = isNumber && (q2 < 0 || q2 > 52);
    return withFooter(
      <Card className="max-w-xl mx-auto">
        <CardHeader>
          <CardTitle className="text-xl">How many weeks ago was your baby born?</CardTitle>
          <CardDescription className="mt-2 text-sm">Best guess is fine.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center gap-2">
            <Switch id="q2-unsure" checked={isNotSure} onCheckedChange={(checked) => setField('q2', checked ? 'not_sure' : null)} />
            <Label htmlFor="q2-unsure" className="text-sm">Not sure</Label>
          </div>
          {!isNotSure && (
            <>
              <Select value={isNumber ? String(q2) : undefined} onValueChange={(v) => setField('q2', Number(v))}>
                <SelectTrigger>
                  <SelectValue placeholder="Weeks" />
                </SelectTrigger>
                <SelectContent>
                  {[...Array(53)].map((_, i) => (
                    <SelectItem key={i} value={String(i)}>
                      {i}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {invalid && <p className="text-sm text-red-600">Please enter 0-52.</p>}
            </>
          )}
        </CardContent>
        <CardFooter className="pt-4 flex items-center justify-between">
          <Button type="button" variant="outline" onClick={() => navigate('/')} className="w-[40%]">
            Exit
          </Button>
          <Button type="button" disabled={q2 === null || submitting} onClick={advance} className="w-[55%]">
            {submitting ? '…' : 'Continue'}
          </Button>
        </CardFooter>
      </Card>
    );
  };

  const q2bScreen = () => {
    const q2 = state.q2 ?? null;
    const showCrossCheck = typeof q2 === 'number' && q2 <= 12;
    return withFooter(
      <Card className="max-w-xl mx-auto">
        <CardHeader>
          <CardTitle className="text-xl">What is your baby's date of birth?</CardTitle>
          <CardDescription className="mt-2 text-sm">
            Best guess is fine — this helps us schedule the right session for your baby's age.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center gap-2">
            <Switch id="q2b-unsure" checked={state.q2b === 'not_sure'} onCheckedChange={(checked) => setField('q2b', checked ? 'not_sure' : null)} />
            <Label htmlFor="q2b-unsure" className="text-sm">Not sure</Label>
          </div>
          {!showCrossCheck && typeof q2 === 'number' && q2 > 12 && (
            <p className="text-sm text-muted-foreground">Skipping — you're outside the 0-12 week window.</p>
          )}
          {showCrossCheck && (
            <>
              <label className="block text-xs font-medium text-muted-foreground">Or pick a date</label>
              <input
                type="date"
                className="mt-1 block w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 touch-target"
                value={state.q2b ?? ''}
                onChange={(e) => setField('q2b', e.target.value || null)}
                disabled={state.q2b === 'not_sure'}
              />
            </>
          )}
        </CardContent>
        <CardFooter className="pt-4 flex items-center justify-between">
          <Button type="button" variant="outline" onClick={() => navigate('/')} className="w-[40%]">
            Exit
          </Button>
          <Button type="button" disabled={submitting} onClick={advance} className="w-[55%]">
            {submitting ? '…' : 'Continue'}
          </Button>
        </CardFooter>
      </Card>
    );
  };

  const q3q4Screen = ({ id, title, options, key }: { id: string; title: string; options: string[]; key: 'q3' | 'q4' }) => (
    singleSelect({
      id,
      title,
      options: options.map((v) => ({ value: v, label: v })),
      value: state[key] ?? null,
      onSelect: (v) => setField(key, v),
      helper: 'Quota only — not used to screen you out.',
      onNext: advance,
    })
  );

  const q3Screen = () => q3q4Screen({ id: 'q3', title: 'How was your baby delivered?', options: ['Vaginal', 'C-section', 'Assisted (vacuum-forceps)', 'Other or not sure', 'Prefer not to say'], key: 'q3' });
  const q4Screen = () => q3q4Screen({ id: 'q4', title: 'How are you feeding your baby right now?', options: ['Exclusive breastfeeding', 'Combo (breast + formula)', 'Formula only', 'Pumping primarily', 'Prefer not to say'], key: 'q4' });

  const q5Screen = () => {
    const q5 = state.q5 ?? null;
    const invalid = q5 !== null && (q5 < 18 || q5 > 45);
    return withFooter(
      <Card className="max-w-xl mx-auto">
        <CardHeader>
          <CardTitle className="text-xl">How old are you?</CardTitle>
          <CardDescription className="mt-2 text-sm">Eligible range: 18-45.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Select value={q5 !== null ? String(q5) : undefined} onValueChange={(v) => setField('q5', Number(v))}>
            <SelectTrigger>
              <SelectValue placeholder="Age" />
            </SelectTrigger>
            <SelectContent>
              {[...Array(28)].map((_, i) => {
                const age = 18 + i;
                return <SelectItem key={age} value={String(age)}>{age}</SelectItem>;
              })}
            </SelectContent>
          </Select>
          {invalid && <p className="text-sm text-red-600">Age outside eligible range (18-45).</p>}
        </CardContent>
        <CardFooter className="pt-4 flex items-center justify-between">
          <Button type="button" variant="outline" onClick={() => navigate('/')} className="w-[40%]">
            Exit
          </Button>
          <Button type="button" disabled={q5 === null || submitting} onClick={advance} className="w-[55%]">
            {submitting ? '…' : 'Continue'}
          </Button>
        </CardFooter>
      </Card>
    );
  };

  const q6Screen = () => (
    singleSelect({
      id: 'q6',
      title: 'What kind of phone do you use most?',
      helper: 'The pilot is app-based and needs a smartphone.',
      options: Q6_OPTIONS,
      value: state.q6 ?? null,
      onSelect: (v) => {
        setField('q6', v);
        if (v === 'other' || v === 'none') setScreen('q22b');
        else advance();
      },
    })
  );

  const phqScreen = ({ id, title, key }: { id: 'q8' | 'q9' | 'q10' | 'q11'; title: string; key: 'q8' | 'q9' | 'q10' | 'q11' }) => (
    singleSelect({
      id,
      title,
      options: PHQ_SCALE.map((o) => ({ value: String(o.value), label: o.label })),
      value: state[key] !== null && state[key] !== undefined ? String(state[key as unknown as keyof ScreeningState]) : null,
      onSelect: (v) => setField(key as keyof ScreeningState, Number(v)),
      helper: 'Over the past 2 weeks.',
      onNext: advance,
    })
  );

  const q8Screen = () => phqScreen({ id: 'q8', title: 'Little interest or pleasure in doing things?', key: 'q8' });
  const q9Screen = () => phqScreen({ id: 'q9', title: 'Feeling down, depressed, or hopeless?', key: 'q9' });
  const q10Screen = () => phqScreen({ id: 'q10', title: 'Feeling nervous, anxious, or on edge?', key: 'q10' });
  const q11Screen = () => phqScreen({ id: 'q11', title: 'Not being able to stop or control worrying?', key: 'q11' });

  const q11aScreen = () => (
    <>
      {singleSelect({
        id: 'q11a',
        title: "Would you like free, confidential support resources now?",
        helper: 'Either answer continues to the next question.',
        options: [{ value: 'yes', label: 'Yes, show me' }, { value: 'no', label: 'No, continue' }],
        value: state.q11a ?? null,
        onSelect: (v) => setField('q11a', v),
        onNext: advance,
        skipIf: !elevated,
      })}
      {elevated && renderCrisisBlock()}
    </>
  );

  const q11bScreen = () => {
    const invalid = state.q11b !== null && state.q11b !== undefined && ![0, 1, 2, 3].includes(state.q11b);
    return withFooter(
      <Card className="max-w-xl mx-auto">
        <CardHeader>
          <CardTitle className="text-xl">In the past 2 weeks, have you had thoughts that you would be better off dead, or of hurting yourself in some way?</CardTitle>
          <CardDescription className="mt-2 text-sm">0 Not at all · 1 Several days · 2 More than half the days · 3 Nearly every day</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <RadioGroup value={state.q11b !== null && state.q11b !== undefined ? String(state.q11b) : undefined} onValueChange={(v) => setField('q11b', Number(v))}>
            {PHQ_SCALE.map((o) => (
              <RadioGroupItem key={o.value} value={String(o.value)} className="touch-target w-full justify-between">
                <span className="text-sm">{o.label}</span>
              </RadioGroupItem>
            ))}
          </RadioGroup>
          {invalid && <p className="text-sm text-red-600">Please select a valid answer.</p>}
        </CardContent>
        {elevated && renderCrisisBlock()}
        <CardFooter className="pt-4 flex items-center justify-between">
          <Button type="button" variant="outline" onClick={() => navigate('/')} className="w-[40%]">
            Exit
          </Button>
          <Button type="button" disabled={state.q11b === null || invalid || submitting} onClick={advance} className="w-[55%]">
            {submitting ? '…' : 'Continue'}
          </Button>
        </CardFooter>
      </Card>
    );
  };

  const q12Screen = () => withFooter(
    <Card className="max-w-xl mx-auto">
      <CardHeader>
        <CardTitle className="text-xl">In the past 2 weeks, about how many nights did you sleep 4+ hours in a row?</CardTitle>
        <CardDescription className="mt-2 text-sm">0-14 nights.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <input
          type="range"
          min="0"
          max="14"
          step="1"
          value={state.q12 ?? 0}
          onChange={(e) => setField('q12', Number(e.target.value))}
          className="w-full h-2 bg-primary-200 rounded-lg appearance-none cursor-pointer accent-primary-600"
        />
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>0</span>
          <span>{String(state.q12 ?? 0)} nights</span>
          <span>14</span>
        </div>
      </CardContent>
      <CardFooter className="pt-4 flex items-center justify-between">
        <Button type="button" variant="outline" onClick={() => navigate('/')} className="w-[40%]">
          Exit
        </Button>
        <Button type="button" disabled={submitting} onClick={advance} className="w-[55%]">
          {submitting ? '…' : 'Continue'}
        </Button>
      </CardFooter>
    </Card>
  );

  const multiSelect = ({ id, title, options, value, onSelect, helper, onNext }: { id: string; title: string; options: string[]; value: string[]; onSelect: (v: string[]) => void; helper?: string; onNext?: () => void }) => (
    withFooter(
      <Card className="max-w-xl mx-auto">
        <CardHeader>
          <CardTitle className="text-xl">{title}</CardTitle>
          {helper && <CardDescription className="mt-2 text-sm">{helper}</CardDescription>}
        </CardHeader>
        <CardContent className="space-y-2">
          {options.map((o) => (
            <div key={o} className="flex items-start gap-3 p-3 rounded-lg border border-input bg-background hover:bg-accent/50 touch-target cursor-pointer transition-colors">
              <Checkbox id={`${id}-${o}`} checked={value.includes(o)} onCheckedChange={(checked) => onSelect(checked ? [...value, o] : value.filter((x) => x !== o))} />
              <Label htmlFor={`${id}-${o}`} className="text-sm leading-snug">{o}</Label>
            </div>
          ))}
        </CardContent>
        <CardFooter className="pt-4 flex items-center justify-between">
          <Button type="button" variant="outline" onClick={() => navigate('/')} className="w-[40%]">
            Exit
          </Button>
          <Button type="button" disabled={submitting} onClick={onNext ?? advance} className="w-[55%]">
            {submitting ? '…' : 'Continue'}
          </Button>
        </CardFooter>
      </Card>
    )
  );

  const q13Screen = () => multiSelect({ id: 'q13', title: 'Do you have any of these recovery situations right now?', options: ['C-section recovery', 'Pelvic floor issues', 'Breastfeeding pain or latch problems', 'None of these', 'Prefer not to say'], value: state.q13 ?? [], onSelect: (v) => setField('q13', v) });
  const q14Screen = () => multiSelect({ id: 'q14', title: "Who's supporting you day to day?", options: ['Partner', 'Family member', 'Friend', 'Hired help (doula, night nurse)', 'Mostly on my own'], value: state.q14 ?? [], onSelect: (v) => setField('q14', v) });

  const q15Screen = () => singleSelect({ id: 'q15', title: 'Are you currently working with anyone for your mental health?', helper: 'Therapist, psychiatrist, or support group — never used for exclusion.', options: [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }, { value: 'prefer_not_to_say', label: 'Prefer not to say' }], value: state.q15 ?? null, onSelect: (v) => setField('q15', v), onNext: advance });

  const q16Screen = () => multiSelect({ id: 'q16', title: 'Race/ethnicity (select all)', helper: 'Optional — diversity tracking.', options: ['American Indian or Alaska Native', 'Asian', 'Black or African American', 'Hispanic or Latino', 'Native Hawaiian or Other Pacific Islander', 'White', 'Prefer not to say'], value: state.q16 ?? [], onSelect: (v) => setField('q16', v) });

  const q17Screen = () => singleSelect({ id: 'q17', title: 'Household income', helper: 'Optional.', options: [{ value: '<25k', label: '< $25k' }, { value: '25-50k', label: '$25-50k' }, { value: '50-100k', label: '$50-100k' }, { value: '>100k', label: '> $100k' }, { value: 'prefer_not_to_say', label: 'Prefer not to say' }], value: state.q17 ?? null, onSelect: (v) => setField('q17', v), onNext: advance });

  const q18Screen = () => withFooter(
    <Card className="max-w-xl mx-auto">
      <CardHeader>
        <CardTitle className="text-xl">ZIP code</CardTitle>
        <CardDescription className="mt-2 text-sm">Optional — geography only (stored as 3-digit prefix).</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <input type="text" placeholder="ZIP code" className="h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 touch-target" value={state.q18 ?? ''} onChange={(e) => setField('q18', e.target.value || undefined)} />
      </CardContent>
      <CardFooter className="pt-4 flex items-center justify-between">
        <Button type="button" variant="outline" onClick={() => navigate('/')} className="w-[40%]">
          Exit
        </Button>
        <Button type="button" disabled={submitting} onClick={advance} className="w-[55%]">
          {submitting ? '…' : 'Continue'}
        </Button>
      </CardFooter>
    </Card>
  );

  const q19Screen = () => singleSelect({ id: 'q19', title: 'Preferred session format', options: [{ value: 'video', label: 'Video (Zoom)' }, { value: 'phone', label: 'Phone only' }, { value: 'no_preference', label: 'No preference' }], value: state.q19 ?? null, onSelect: (v) => setField('q19', v), onNext: advance });
  const q20Screen = () => multiSelect({ id: 'q20', title: 'Best times (select all)', helper: 'Optional.', options: ['Weekday mornings', 'Weekday afternoons', 'Weekday evenings', 'Weekends'], value: state.q20 ?? [], onSelect: (v) => setField('q20', v) });
  const q21Screen = () => singleSelect({ id: 'q21', title: 'If eligible, when could you start?', options: [{ value: 'this_week', label: 'This week' }, { value: 'next_week', label: 'Next week' }, { value: 'later', label: 'Later' }, { value: 'not_sure', label: 'Not sure' }], value: state.q21 ?? null, onSelect: (v) => setField('q21', v), onNext: advance });

  const q22Screen = () => withFooter(
    <Card className="max-w-xl mx-auto">
      <CardHeader>
        <CardTitle className="text-xl">Contact information</CardTitle>
        <CardDescription className="mt-2 text-sm">Optional — used for reminders only.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-2">
          <Label>First name</Label>
          <input type="text" placeholder="First name" className="h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 touch-target" value={state.q22?.firstName ?? ''} onChange={(e) => setField('q22', { ...state.q22, firstName: e.target.value || undefined })} />
        </div>
        <div className="space-y-2">
          <Label>Email</Label>
          <input type="email" placeholder="Email" className="h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 touch-target" value={state.q22?.email ?? ''} onChange={(e) => setField('q22', { ...state.q22, email: e.target.value || undefined })} />
        </div>
        <div className="space-y-2">
          <Label>Phone for reminders (optional)</Label>
          <input type="tel" placeholder="Phone" className="h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 touch-target" value={state.q22?.phone ?? ''} onChange={(e) => setField('q22', { ...state.q22, phone: e.target.value || undefined })} />
        </div>
      </CardContent>
      <CardFooter className="pt-4 flex items-center justify-between">
        <Button type="button" variant="outline" onClick={() => navigate('/')} className="w-[40%]">
          Exit
        </Button>
        <Button type="button" disabled={submitting} onClick={advance} className="w-[55%]">
          {submitting ? '…' : 'Continue'}
        </Button>
      </CardFooter>
    </Card>
  );

  const q22bScreen = () => singleSelect({ id: 'q22b', title: "If this study can't include you this round, may we email you about future Firstweeks research studies?", helper: "You can say no — it changes nothing else.", options: [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }], value: state.q22b ?? null, onSelect: (v) => setField('q22b', v), onNext: advance });

  const closeCopy: Record<'close-eligible' | 'close-elevated' | 'close-carefirst' | 'close-ineligible' | 'close-manual-review' | 'close-polite' | 'close-quota', string> = {
    'close-eligible': "Thank you — you're eligible! Next, we'll email you the consent form (5 min, includes a short addendum about waitlist recruitment) and a scheduling link. Compensation is $75, paid whether or not you finish everything.",
    'close-elevated': "Thank you — you're eligible! A member of our research team may reach out to make sure you have the support you need. You can always email research@firstweeks.app.",
    'close-carefirst': "Thank you for telling us honestly. We've paused everything study-related. Right now, this matters most: a real person from our team will call you soon — just to check in, not to sign you up for anything.",
    'close-ineligible': "Thank you for your time. You're not eligible for this round, but your waitlist status is unaffected. We'll keep you in mind for future studies.",
    'close-manual-review': "Thank you — we need to double-check one thing before we can confirm your spot. You're still in the running, and your waitlist status is unaffected. A member of our team will review your answers and get back to you soon.",
    'close-polite': "No problem — your waitlist status is unaffected. We hope to see you in a future study.",
    'close-quota': "Thank you for your interest. This round is full, but we'll contact you about future sessions when space opens up.",
  };

  const getIneligibleCopy = (disqualifyReason?: string | null) => {
    if (!disqualifyReason) return closeCopy['close-ineligible'];
    const lower = disqualifyReason.toLowerCase();
    if (lower.includes('first-time') || lower.includes('first baby')) {
      return "Thank you for your time. This study is for first-time parents, but your waitlist status is unaffected. We'll keep you in mind for future studies.";
    }
    if (lower.includes('12 week') || lower.includes('out-of-range')) {
      return "Thank you for your time. We can't confirm you're within the 0-12 week postpartum window, but your waitlist status is unaffected. We'll keep you in mind for future studies.";
    }
    if (lower.includes('remote video') || lower.includes('format')) {
      return "Thank you for your interest. This round's session format isn't a match, but your waitlist status is unaffected. We'll keep you in mind for future studies.";
    }
    if (lower.includes('age outside')) {
      return "Thank you for your time. Your age is outside the eligible range (18-45), but your waitlist status is unaffected. We'll keep you in mind for future studies.";
    }
    return closeCopy['close-ineligible'];
  };

  const renderClose = (screen: Screen) => {
    const showCrisis = screen === 'close-eligible' || screen === 'close-elevated' || screen === 'close-carefirst' || screen === 'close-ineligible' || screen === 'close-manual-review' || screen === 'close-polite' || screen === 'close-quota';
    const copy = screen === 'close-ineligible' ? getIneligibleCopy(lastDisqualifyReason) : closeCopy[screen as keyof typeof closeCopy];
    return withFooter(
      <Card className="max-w-xl mx-auto">
        <CardHeader className={screen === 'close-carefirst' ? 'border-b-rose-200 bg-rose-50/50' : ''}>
          <CardTitle className={cn('text-xl', screen === 'close-carefirst' ? 'text-rose-900' : '')}>
            {screen === 'close-carefirst' ? 'Thank you for telling us' : screen === 'close-eligible' ? "You're eligible!" : screen === 'close-polite' ? 'Thank you' : screen === 'close-quota' ? 'Round is full' : screen === 'close-manual-review' ? 'We need to double-check one thing' : 'Thank you'}
          </CardTitle>
          <CardDescription className={cn('mt-2 text-sm leading-relaxed', screen === 'close-carefirst' ? 'text-rose-900' : 'text-muted-foreground')}>
            {copy}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {screen === 'close-elevated' && <p className="mb-4 text-sm text-rose-700">A member of our research team may reach out to make sure you have the support you need. You can always email research@firstweeks.app.</p>}
          {showCrisis && renderCrisisBlock()}
        </CardContent>
        <CardFooter className="pt-6">
          <Button type="button" onClick={() => navigate('/')} className="w-full">
            Back to homepage
          </Button>
        </CardFooter>
      </Card>
    );
  };

  const handleSubmit = useCallback(async () => {
    setSubmitting(true);
    setError(null);
    try {
      const answers: Record<string, unknown> = {
        q01: state.q01,
        q1: state.q1,
        q2: state.q2,
        q2b: state.q2b,
        q3: state.q3,
        q4: state.q4,
        q5: state.q5,
        q6: state.q6,
        q8: state.q8,
        q9: state.q9,
        q10: state.q10,
        q11: state.q11,
        q11a: state.q11a,
        q11b: state.q11b,
        q12: state.q12,
        q13: state.q13,
        q14: state.q14,
        q15: state.q15,
        q16: state.q16,
        q17: state.q17,
        q18: state.q18,
        q19: state.q19,
        q20: state.q20,
        q21: state.q21,
        q22: state.q22,
        q22b: state.q22b,
      };
      const result = await publicApi.submitScreening({ consented: true, consentVersion: 'v1.5-2026-11', answers, source: sourceRef.current });
      // Spec §4 close-screen selection (first match wins):
      // C1: sameDayCall (q11b > 0) → care-first close
      // C2: safetyFlag && !disqualified → elevated close (no scheduling link)
      // C3: manualReview && !disqualified → manual-review hold
      // C4: disqualified → disqualifyReason-keyed ineligible close
      // C5: eligible → q22b=false ? polite close : eligible close
      if (result.sameDayCall) setScreen('close-carefirst');
      else if (result.safetyFlag && !result.disqualified) setScreen('close-elevated');
      else if (result.manualReview && !result.disqualified) setScreen('close-manual-review');
      else if (result.disqualified) {
        setLastDisqualifyReason(result.disqualifyReason ?? null);
        setScreen('close-ineligible');
      } else if (result.q22b === false) {
        setScreen('close-polite');
      } else {
        setScreen('close-eligible');
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 400 && err.code === 'CONSENT_REQUIRED') {
        setScreen('consent');
        setError('Please agree to be contacted about this research study before continuing.');
      } else {
        setSubmitting(false);
        setError(err instanceof Error ? err.message : 'Submission failed. Please try again.');
      }
    } finally {
      if (!error) setSubmitting(false);
    }
  }, [state, error]);

  const currentScreenComponents: Record<Screen, () => JSX.Element | null> = {
    consent: () => consentScreen,
    q1: q1Screen,
    q2: q2Screen,
    q2b: q2bScreen,
    q3: q3Screen,
    q4: q4Screen,
    q5: q5Screen,
    q6: q6Screen,
    q8: q8Screen,
    q9: q9Screen,
    q10: q10Screen,
    q11: q11Screen,
    q11a: q11aScreen,
    q11b: q11bScreen,
    q12: q12Screen,
    q13: q13Screen,
    q14: q14Screen,
    q15: q15Screen,
    q16: q16Screen,
    q17: q17Screen,
    q18: q18Screen,
    q19: q19Screen,
    q20: q20Screen,
    q21: q21Screen,
    q22: q22Screen,
    q22b: q22bScreen,
    'close-eligible': () => renderClose('close-eligible'),
    'close-elevated': () => renderClose('close-elevated'),
    'close-carefirst': () => renderClose('close-carefirst'),
    'close-ineligible': () => renderClose('close-ineligible'),
    'close-manual-review': () => renderClose('close-manual-review'),
    'close-polite': () => renderClose('close-polite'),
    'close-quota': () => renderClose('close-quota'),
  };

  const hasSubmit = screen === 'q22b';
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="mx-auto flex w-full max-w-xl items-center justify-between px-5 py-4">
        <Button type="button" variant="ghost" size="sm" onClick={() => navigate('/')} className="text-sm">
          <ArrowLeft className="mr-2 h-4 w-4" /> Back to homepage
        </Button>
        <span className="text-xs font-semibold text-muted-foreground">Firstweeks research screener</span>
      </header>
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-5 py-8">
        {error && (
          <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-600" role="alert">
            {error}
          </div>
        )}
        {currentScreenComponents[screen]()}
        {hasSubmit && submitting && !error && (
          <div className="mt-4 flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary-600 border-t-transparent" />
            Submitting…
          </div>
        )}
        {hasSubmit && !submitting && !error && screen === 'q22b' && (
          <div className="mt-6 flex justify-center">
            <Button type="button" onClick={handleSubmit} className="w-full">
              Submit screener
            </Button>
          </div>
        )}
      </main>
    </div>
  );
}
