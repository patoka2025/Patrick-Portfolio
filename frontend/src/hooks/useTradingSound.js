import { useCallback, useRef, useEffect } from 'react';

// Web Audio API based sound generator for trading signals
export const useTradingSound = () => {
  const audioContextRef = useRef(null);
  const isEnabledRef = useRef(true);

  // Initialize AudioContext on first user interaction
  const initAudioContext = useCallback(() => {
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || window.webkitAudioContext)();
    }
    return audioContextRef.current;
  }, []);

  // Generate BUY sound - ascending pleasant tone (success feel)
  const playBuySound = useCallback(() => {
    if (!isEnabledRef.current) return;
    
    const ctx = initAudioContext();
    if (ctx.state === 'suspended') ctx.resume();

    const now = ctx.currentTime;
    
    // Create oscillators for a pleasant chord
    const frequencies = [523.25, 659.25, 783.99]; // C5, E5, G5 - Major chord
    
    frequencies.forEach((freq, index) => {
      const oscillator = ctx.createOscillator();
      const gainNode = ctx.createGain();
      
      oscillator.connect(gainNode);
      gainNode.connect(ctx.destination);
      
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(freq, now);
      
      // Stagger the notes slightly for arpeggio effect
      const startTime = now + (index * 0.05);
      
      gainNode.gain.setValueAtTime(0, startTime);
      gainNode.gain.linearRampToValueAtTime(0.3, startTime + 0.05);
      gainNode.gain.linearRampToValueAtTime(0.2, startTime + 0.2);
      gainNode.gain.linearRampToValueAtTime(0, startTime + 0.5);
      
      oscillator.start(startTime);
      oscillator.stop(startTime + 0.5);
    });

    // Add a rising sweep for extra "buy" feel
    const sweepOsc = ctx.createOscillator();
    const sweepGain = ctx.createGain();
    sweepOsc.connect(sweepGain);
    sweepGain.connect(ctx.destination);
    
    sweepOsc.type = 'sine';
    sweepOsc.frequency.setValueAtTime(400, now);
    sweepOsc.frequency.linearRampToValueAtTime(800, now + 0.3);
    
    sweepGain.gain.setValueAtTime(0.1, now);
    sweepGain.gain.linearRampToValueAtTime(0, now + 0.3);
    
    sweepOsc.start(now);
    sweepOsc.stop(now + 0.3);
  }, [initAudioContext]);

  // Generate SELL sound - descending alert tone (warning feel)
  const playSellSound = useCallback(() => {
    if (!isEnabledRef.current) return;
    
    const ctx = initAudioContext();
    if (ctx.state === 'suspended') ctx.resume();

    const now = ctx.currentTime;
    
    // Create oscillators for a minor chord
    const frequencies = [493.88, 587.33, 739.99]; // B4, D5, F#5 - diminished feel
    
    frequencies.forEach((freq, index) => {
      const oscillator = ctx.createOscillator();
      const gainNode = ctx.createGain();
      
      oscillator.connect(gainNode);
      gainNode.connect(ctx.destination);
      
      oscillator.type = 'triangle';
      oscillator.frequency.setValueAtTime(freq, now);
      
      const startTime = now + (index * 0.03);
      
      gainNode.gain.setValueAtTime(0, startTime);
      gainNode.gain.linearRampToValueAtTime(0.25, startTime + 0.03);
      gainNode.gain.linearRampToValueAtTime(0.15, startTime + 0.15);
      gainNode.gain.linearRampToValueAtTime(0, startTime + 0.4);
      
      oscillator.start(startTime);
      oscillator.stop(startTime + 0.4);
    });

    // Add a falling sweep for "sell" warning feel
    const sweepOsc = ctx.createOscillator();
    const sweepGain = ctx.createGain();
    sweepOsc.connect(sweepGain);
    sweepGain.connect(ctx.destination);
    
    sweepOsc.type = 'sawtooth';
    sweepOsc.frequency.setValueAtTime(600, now);
    sweepOsc.frequency.linearRampToValueAtTime(300, now + 0.3);
    
    sweepGain.gain.setValueAtTime(0.08, now);
    sweepGain.gain.linearRampToValueAtTime(0, now + 0.3);
    
    sweepOsc.start(now);
    sweepOsc.stop(now + 0.3);
  }, [initAudioContext]);

  // Generate STRONG BUY sound - more emphatic
  const playStrongBuySound = useCallback(() => {
    if (!isEnabledRef.current) return;
    
    const ctx = initAudioContext();
    if (ctx.state === 'suspended') ctx.resume();

    const now = ctx.currentTime;
    
    // Play buy sound twice with slight delay
    playBuySound();
    
    setTimeout(() => {
      const frequencies = [659.25, 783.99, 987.77]; // E5, G5, B5 - higher chord
      
      frequencies.forEach((freq, index) => {
        const oscillator = ctx.createOscillator();
        const gainNode = ctx.createGain();
        
        oscillator.connect(gainNode);
        gainNode.connect(ctx.destination);
        
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(freq, ctx.currentTime);
        
        const startTime = ctx.currentTime + (index * 0.04);
        
        gainNode.gain.setValueAtTime(0, startTime);
        gainNode.gain.linearRampToValueAtTime(0.25, startTime + 0.04);
        gainNode.gain.linearRampToValueAtTime(0, startTime + 0.4);
        
        oscillator.start(startTime);
        oscillator.stop(startTime + 0.4);
      });
    }, 300);
  }, [initAudioContext, playBuySound]);

  // Generate STRONG SELL sound - more urgent
  const playStrongSellSound = useCallback(() => {
    if (!isEnabledRef.current) return;
    
    const ctx = initAudioContext();
    if (ctx.state === 'suspended') ctx.resume();

    const now = ctx.currentTime;
    
    // Double beep pattern for urgency
    [0, 0.2].forEach(delay => {
      const oscillator = ctx.createOscillator();
      const gainNode = ctx.createGain();
      
      oscillator.connect(gainNode);
      gainNode.connect(ctx.destination);
      
      oscillator.type = 'square';
      oscillator.frequency.setValueAtTime(440, now + delay);
      oscillator.frequency.linearRampToValueAtTime(330, now + delay + 0.15);
      
      gainNode.gain.setValueAtTime(0, now + delay);
      gainNode.gain.linearRampToValueAtTime(0.15, now + delay + 0.02);
      gainNode.gain.linearRampToValueAtTime(0, now + delay + 0.15);
      
      oscillator.start(now + delay);
      oscillator.stop(now + delay + 0.15);
    });
    
    // Add the sell chord after
    setTimeout(() => playSellSound(), 400);
  }, [initAudioContext, playSellSound]);

  // Alert triggered sound
  const playAlertSound = useCallback(() => {
    if (!isEnabledRef.current) return;
    
    const ctx = initAudioContext();
    if (ctx.state === 'suspended') ctx.resume();

    const now = ctx.currentTime;
    
    // Three beep notification
    [0, 0.15, 0.3].forEach(delay => {
      const oscillator = ctx.createOscillator();
      const gainNode = ctx.createGain();
      
      oscillator.connect(gainNode);
      gainNode.connect(ctx.destination);
      
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(880, now + delay);
      
      gainNode.gain.setValueAtTime(0, now + delay);
      gainNode.gain.linearRampToValueAtTime(0.2, now + delay + 0.02);
      gainNode.gain.linearRampToValueAtTime(0, now + delay + 0.1);
      
      oscillator.start(now + delay);
      oscillator.stop(now + delay + 0.1);
    });
  }, [initAudioContext]);

  // Set enabled state
  const setEnabled = useCallback((enabled) => {
    isEnabledRef.current = enabled;
    // Initialize audio context on enable (requires user interaction)
    if (enabled) {
      initAudioContext();
    }
  }, [initAudioContext]);

  // Play sound based on signal
  const playSignalSound = useCallback((signal) => {
    if (!signal || !isEnabledRef.current) return;
    
    switch (signal) {
      case 'STRONG_BUY':
        playStrongBuySound();
        break;
      case 'BUY':
        playBuySound();
        break;
      case 'STRONG_SELL':
        playStrongSellSound();
        break;
      case 'SELL':
        playSellSound();
        break;
      default:
        // No sound for HOLD
        break;
    }
  }, [playBuySound, playSellSound, playStrongBuySound, playStrongSellSound]);

  // Cleanup
  useEffect(() => {
    return () => {
      if (audioContextRef.current) {
        audioContextRef.current.close();
      }
    };
  }, []);

  return {
    playBuySound,
    playSellSound,
    playStrongBuySound,
    playStrongSellSound,
    playAlertSound,
    playSignalSound,
    setEnabled,
    isEnabled: isEnabledRef.current
  };
};

export default useTradingSound;
