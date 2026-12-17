export interface TranslatedAuthError {
  message: string;
  suggestGoogle?: boolean;
  suggestLoginTab?: boolean;
}

/**
 * Translates Firebase Auth error codes into clear, user-friendly French messages.
 */
export function translateFirebaseAuthError(err: unknown): TranslatedAuthError {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
  const rawMessage = err instanceof Error ? err.message : String(err ?? '');

  if (code === 'auth/email-already-in-use' || rawMessage.includes('email-already-in-use')) {
    return {
      message: 'Un compte existe déjà avec cette adresse e-mail. Cliquez sur « Se connecter ».',
      suggestLoginTab: true,
    };
  }

  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found' ||
    rawMessage.includes('invalid-credential') ||
    rawMessage.includes('wrong-password') ||
    rawMessage.includes('user-not-found')
  ) {
    return {
      message: 'Adresse e-mail ou mot de passe incorrect.',
    };
  }

  if (code === 'auth/invalid-email' || rawMessage.includes('invalid-email')) {
    return {
      message: 'Veuillez saisir une adresse e-mail valide.',
    };
  }

  if (code === 'auth/weak-password' || rawMessage.includes('weak-password')) {
    return {
      message: 'Le mot de passe doit contenir au moins 6 caractères.',
    };
  }

  if (code === 'auth/operation-not-allowed' || rawMessage.includes('operation-not-allowed')) {
    return {
      message:
        'L’inscription par e-mail n’est pas encore activée dans Firebase Console. Utilisez le bouton Google ci-dessous pour vous connecter sans erreur.',
      suggestGoogle: true,
    };
  }

  if (code === 'auth/too-many-requests' || rawMessage.includes('too-many-requests')) {
    return {
      message: 'Trop de tentatives. Patientez quelques instants ou utilisez Google.',
      suggestGoogle: true,
    };
  }

  if (code === 'auth/popup-blocked' || rawMessage.includes('popup-blocked')) {
    return {
      message:
        'La fenêtre Google a été bloquée par votre navigateur. Autorisez les pop-ups pour ce site et réessayez.',
    };
  }

  if (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request' ||
    rawMessage.includes('popup-closed-by-user')
  ) {
    return {
      message: 'Connexion annulée avant la fin.',
    };
  }

  if (code === 'auth/network-request-failed' || rawMessage.includes('network-request-failed')) {
    return {
      message: 'Connexion réseau impossible. Vérifiez votre accès internet et réessayez.',
    };
  }

  return {
    message: 'Impossible de finaliser l’authentification. Vérifiez vos informations ou utilisez Google.',
    suggestGoogle: true,
  };
}
