import React from 'react';
import { Theme } from '../App';
import LiquidGlassSettingsModal from './settings/LiquidGlassSettingsModal';

interface SettingsModalProps {
  onClose: () => void;
  userEmail?: string;
  theme?: Theme;
  toggleTheme?: () => void;
  onNavigate?: (view: string) => void;
}

const SettingsModal: React.FC<SettingsModalProps> = ({
  onClose,
  userEmail,
  theme,
  toggleTheme,
  onNavigate,
}) => {
  return (
    <LiquidGlassSettingsModal
      onClose={onClose}
      userEmail={userEmail}
      theme={theme}
      toggleTheme={toggleTheme}
      onNavigate={onNavigate}
    />
  );
};

export default SettingsModal;
