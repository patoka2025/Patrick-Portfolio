import { useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { 
  Plus, 
  Trash2, 
  Bell, 
  BellOff,
  TrendingUp,
  TrendingDown,
  CheckCircle2
} from "lucide-react";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

export const AlertsPanel = ({ alerts, selectedPair, currentPrice, onRefresh }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [newAlert, setNewAlert] = useState({
    symbol: selectedPair.symbol,
    condition: "above",
    target_price: ""
  });

  const handleCreateAlert = async () => {
    if (!newAlert.target_price) {
      toast.error("Please enter a target price");
      return;
    }

    setLoading(true);
    try {
      await axios.post(`${API}/alerts`, {
        symbol: selectedPair.symbol,
        condition: newAlert.condition,
        target_price: parseFloat(newAlert.target_price)
      });
      toast.success("Alert created successfully");
      setIsOpen(false);
      setNewAlert({ symbol: selectedPair.symbol, condition: "above", target_price: "" });
      onRefresh();
    } catch (error) {
      toast.error("Failed to create alert");
      console.error(error);
    }
    setLoading(false);
  };

  const handleDeleteAlert = async (alertId) => {
    try {
      await axios.delete(`${API}/alerts/${alertId}`);
      toast.success("Alert deleted");
      onRefresh();
    } catch (error) {
      toast.error("Failed to delete alert");
      console.error(error);
    }
  };

  const handleToggleAlert = async (alertId) => {
    try {
      await axios.put(`${API}/alerts/${alertId}/toggle`);
      onRefresh();
    } catch (error) {
      toast.error("Failed to toggle alert");
      console.error(error);
    }
  };

  const pairAlerts = alerts.filter(a => a.symbol === selectedPair.symbol);
  const otherAlerts = alerts.filter(a => a.symbol !== selectedPair.symbol);

  return (
    <div data-testid="alerts-panel">
      {/* Create Alert Button */}
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogTrigger asChild>
          <Button 
            variant="outline" 
            size="sm" 
            className="w-full rounded-none font-mono uppercase tracking-widest text-xs mb-4 btn-glow"
            data-testid="create-alert-btn"
          >
            <Plus className="w-4 h-4 mr-2" />
            New Alert
          </Button>
        </DialogTrigger>
        <DialogContent className="bg-card border-border">
          <DialogHeader>
            <DialogTitle className="font-mono">Create Price Alert</DialogTitle>
            <DialogDescription>
              Get notified when {selectedPair.symbol} reaches your target price.
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label className="text-xs font-mono uppercase tracking-wider">Pair</Label>
              <Input 
                value={selectedPair.symbol} 
                disabled 
                className="font-mono bg-secondary/50"
              />
            </div>
            
            <div className="space-y-2">
              <Label className="text-xs font-mono uppercase tracking-wider">Condition</Label>
              <Select 
                value={newAlert.condition} 
                onValueChange={(value) => setNewAlert({...newAlert, condition: value})}
              >
                <SelectTrigger className="font-mono" data-testid="condition-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="above">
                    <div className="flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-[#00FF94]" />
                      Price goes above
                    </div>
                  </SelectItem>
                  <SelectItem value="below">
                    <div className="flex items-center gap-2">
                      <TrendingDown className="w-4 h-4 text-[#FF0055]" />
                      Price goes below
                    </div>
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            
            <div className="space-y-2">
              <Label className="text-xs font-mono uppercase tracking-wider">Target Price</Label>
              <Input 
                type="number"
                step="0.00001"
                placeholder={currentPrice?.toFixed(5) || "0.00000"}
                value={newAlert.target_price}
                onChange={(e) => setNewAlert({...newAlert, target_price: e.target.value})}
                className="font-mono"
                data-testid="target-price-input"
              />
              {currentPrice && (
                <p className="text-xs text-muted-foreground font-mono">
                  Current price: {currentPrice.toFixed(5)}
                </p>
              )}
            </div>
          </div>
          
          <DialogFooter>
            <Button 
              variant="outline" 
              onClick={() => setIsOpen(false)}
              className="rounded-none font-mono uppercase tracking-widest text-xs"
            >
              Cancel
            </Button>
            <Button 
              onClick={handleCreateAlert}
              disabled={loading}
              className="rounded-none font-mono uppercase tracking-widest text-xs bg-[#00F0FF] text-black hover:bg-[#00F0FF]/80"
              data-testid="submit-alert-btn"
            >
              {loading ? "Creating..." : "Create Alert"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Alerts List */}
      <ScrollArea className="h-[300px]">
        {alerts.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            <BellOff className="w-8 h-8 mx-auto mb-2 opacity-50" />
            <p className="text-sm font-mono">No alerts set</p>
            <p className="text-xs mt-1">Create an alert to get notified</p>
          </div>
        ) : (
          <div className="space-y-2">
            {/* Current pair alerts first */}
            {pairAlerts.length > 0 && (
              <div className="mb-4">
                <h4 className="text-xs font-mono uppercase tracking-wider text-muted-foreground mb-2">
                  {selectedPair.symbol} Alerts
                </h4>
                {pairAlerts.map((alert) => (
                  <AlertItem 
                    key={alert.id} 
                    alert={alert} 
                    onDelete={handleDeleteAlert}
                    onToggle={handleToggleAlert}
                    isCurrentPair={true}
                  />
                ))}
              </div>
            )}
            
            {/* Other alerts */}
            {otherAlerts.length > 0 && (
              <div>
                <h4 className="text-xs font-mono uppercase tracking-wider text-muted-foreground mb-2">
                  Other Alerts
                </h4>
                {otherAlerts.map((alert) => (
                  <AlertItem 
                    key={alert.id} 
                    alert={alert} 
                    onDelete={handleDeleteAlert}
                    onToggle={handleToggleAlert}
                    isCurrentPair={false}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </ScrollArea>
    </div>
  );
};

const AlertItem = ({ alert, onDelete, onToggle, isCurrentPair }) => {
  return (
    <div 
      className={`p-3 rounded-sm border mb-2 transition-all ${
        alert.is_triggered 
          ? 'bg-[#00FF94]/5 border-[#00FF94]/30' 
          : alert.is_active 
            ? 'bg-secondary/30 border-border/40' 
            : 'bg-secondary/10 border-border/20 opacity-60'
      }`}
      data-testid={`alert-item-${alert.id}`}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {alert.is_triggered ? (
            <CheckCircle2 className="w-4 h-4 text-[#00FF94]" />
          ) : alert.condition === "above" ? (
            <TrendingUp className="w-4 h-4 text-[#00FF94]" />
          ) : (
            <TrendingDown className="w-4 h-4 text-[#FF0055]" />
          )}
          <div>
            <div className="font-mono text-sm">
              <span className="text-muted-foreground">{alert.symbol}</span>
              <span className="mx-1">{alert.condition === "above" ? ">" : "<"}</span>
              <span className={alert.condition === "above" ? "text-[#00FF94]" : "text-[#FF0055]"}>
                {alert.target_price.toFixed(5)}
              </span>
            </div>
            {alert.is_triggered && (
              <div className="text-[10px] text-[#00FF94] font-mono">
                Triggered at {new Date(alert.triggered_at).toLocaleString()}
              </div>
            )}
          </div>
        </div>
        
        <div className="flex items-center gap-2">
          {!alert.is_triggered && (
            <Switch
              checked={alert.is_active}
              onCheckedChange={() => onToggle(alert.id)}
              className="data-[state=checked]:bg-[#00F0FF]"
              data-testid={`toggle-alert-${alert.id}`}
            />
          )}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => onDelete(alert.id)}
            className="h-8 w-8 text-muted-foreground hover:text-[#FF0055]"
            data-testid={`delete-alert-${alert.id}`}
          >
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      </div>
    </div>
  );
};

export default AlertsPanel;
