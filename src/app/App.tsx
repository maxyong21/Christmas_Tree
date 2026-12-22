import { lazy, Suspense, useEffect, useState } from 'react';
import { useExperienceStore } from '../store/experienceStore';
import { detectCapabilities } from '../utils/deviceCapabilities';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { useHandTracking } from '../hooks/useHandTracking';
import { useCelebrationAudio } from '../hooks/useCelebrationAudio';
import { audio } from '../audio/audio';
import { WelcomeScreen } from '../components/UI/WelcomeScreen';
import { HUD } from '../components/UI/HUD';
import { ChristmasMessage } from '../components/UI/ChristmasMessage';
import { SoundPrompt } from '../components/UI/MusicControls';
import { StatsOverlay } from '../components/UI/StatsOverlay';
import { QUALITY_ORDER, type QualityLevel } from '../particles/ParticlePresets';

const loadExperience = () => import('./Experience');
const Experience = lazy(loadExperience);

const showStats = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('stats');

export default function App() {
  const stage = useExperienceStore((s) => s.stage);
  const enter = useExperienceStore((s) => s.enter);
  const capabilities = useExperienceStore((s) => s.capabilities);
  const uiVisible = useExperienceStore((s) => s.uiVisible);
  const [welcomeMounted, setWelcomeMounted] = useState(true);

  useEffect(() => {
    const store = useExperienceStore.getState();
    store.setCapabilities(detectCapabilities());
    // Developer override for performance testing, e.g. ?quality=ultra
    const q = new URLSearchParams(window.location.search).get('quality');
    if (q && (QUALITY_ORDER as string[]).includes(q)) store.setQuality(q as QualityLevel);
    // Warm the 3D bundle while the welcome screen is showing.
    void loadExperience();
  }, []);

  useEffect(() => {
    if (stage !== 'experience') return;
    const id = setTimeout(() => setWelcomeMounted(false), 1300);
    return () => clearTimeout(id);
  }, [stage]);

  useKeyboardShortcuts(stage === 'experience');
  useHandTracking(stage === 'experience');
  useCelebrationAudio(stage === 'experience');

  const onEnter = () => {
    // Inside the click, so the browser allows sound later; nothing is played yet.
    audio.unlock();
    enter();
  };

  const inExperience = stage === 'experience';

  return (
    <>
      {inExperience && (
        <Suspense fallback={null}>
          <Experience />
          <ChristmasMessage />
          <HUD />
          <SoundPrompt />
          {showStats && uiVisible && <StatsOverlay />}
        </Suspense>
      )}
      {welcomeMounted && (
        <WelcomeScreen leaving={inExperience} supported={capabilities ? capabilities.webgl2 : null} onEnter={onEnter} />
      )}
    </>
  );
}
