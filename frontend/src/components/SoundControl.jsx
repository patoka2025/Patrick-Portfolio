import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Volume2, VolumeX, Bell, BellRing } from "lucide-react";

export const SoundControl = ({ 
  soundEnabled, 
  setSoundEnabled, 
  currentSignal, 
  playSignalSound,
  playBuySound,
  playSellSound,
  playAlertSound
}) => {
  const [lastPlayedSignal, setLastPlayedSignal] = useState(null);
  const previousSignalRef = useRef(null);

  // Play sound when signal changes
  useEffect(() => {
    if (!soundEnabled || !currentSignal) return;
    
    // Only play if signal actually changed and is actionable
    if (currentSignal !== previousSignalRef.current && 
        currentSignal !== 'HOLD' && 
        currentSignal !== 'ANALYZING') {
      playSignalSound(currentSignal);
      setLastPlayedSignal(currentSignal);
    }
    
    previousSignalRef.current = currentSignal;
  }, [currentSignal, soundEnabled, playSignalSound]);

  const handleToggleSound = () => {
    const newState = !soundEnabled;
    setSoundEnabled(newState);
    
    // Play a test sound when enabling
    if (newState) {
      // Small beep to confirm sound is enabled
      playAlertSound();
    }
  };

  const handleTestBuy = () => {
    playBuySound();
  };

  const handleTestSell = () => {
    playSellSound();
  };

  return (
    <div className="flex items-center gap-2">
      <DropdownMenu>
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <Button
                  variant={soundEnabled ? "default" : "outline"}
                  size="sm"
                  className={`rounded-none font-mono uppercase tracking-widest text-xs ${
                    soundEnabled 
                      ? 'bg-[#00F0FF] text-black hover:bg-[#00F0FF]/80' 
                      : ''
                  }`}
                  data-testid="sound-toggle-btn"
                >
                  {soundEnabled ? (
                    <Volume2 className="w-4 h-4 mr-2" />
                  ) : (
                    <VolumeX className="w-4 h-4 mr-2" />
                  )}
                  {soundEnabled ? "Sound On" : "Sound Off"}
                </Button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent>
              <p>Audio alerts for trading signals</p>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
        
        <DropdownMenuContent className="bg-card border-border">
          <DropdownMenuLabel className="font-mono text-xs">Sound Settings</DropdownMenuLabel>
          <DropdownMenuSeparator />
          
          <DropdownMenuItem 
            onClick={handleToggleSound}
            className="cursor-pointer"
            data-testid="toggle-sound-menu"
          >
            {soundEnabled ? (
              <>
                <VolumeX className="w-4 h-4 mr-2" />
                Disable Sounds
              </>
            ) : (
              <>
                <Volume2 className="w-4 h-4 mr-2" />
                Enable Sounds
              </>
            )}
          </DropdownMenuItem>
          
          <DropdownMenuSeparator />
          <DropdownMenuLabel className="font-mono text-xs text-muted-foreground">Test Sounds</DropdownMenuLabel>
          
          <DropdownMenuItem 
            onClick={handleTestBuy}
            className="cursor-pointer text-[#00FF94]"
            data-testid="test-buy-sound"
          >
            <BellRing className="w-4 h-4 mr-2" />
            Test BUY Sound
          </DropdownMenuItem>
          
          <DropdownMenuItem 
            onClick={handleTestSell}
            className="cursor-pointer text-[#FF0055]"
            data-testid="test-sell-sound"
          >
            <BellRing className="w-4 h-4 mr-2" />
            Test SELL Sound
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Last Signal Indicator */}
      {lastPlayedSignal && soundEnabled && (
        <Badge 
          variant="outline" 
          className={`font-mono text-[10px] px-2 py-0 rounded-none ${
            lastPlayedSignal.includes('BUY') 
              ? 'text-[#00FF94] border-[#00FF94]/30' 
              : 'text-[#FF0055] border-[#FF0055]/30'
          }`}
        >
          <Bell className="w-3 h-3 mr-1" />
          {lastPlayedSignal}
        </Badge>
      )}
    </div>
  );
};

export default SoundControl;
