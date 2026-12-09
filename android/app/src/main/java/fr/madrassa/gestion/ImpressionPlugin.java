package fr.madrassa.gestion;

import android.content.Context;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.webkit.WebView;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Impression de la page affichée (fiche d'inscription, reçu) par le service d'impression Android.
 * La WebView ignore window.print() : on passe par PrintManager, qui respecte le CSS @media print
 * et propose « Enregistrer au format PDF ».
 */
@CapacitorPlugin(name = "Impression")
public class ImpressionPlugin extends Plugin {

    @PluginMethod
    public void imprimer(PluginCall call) {
        final String titre = call.getString("titre", "Madrassa");
        getActivity().runOnUiThread(() -> {
            try {
                PrintManager pm = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                WebView wv = getBridge().getWebView();
                PrintDocumentAdapter adapter = wv.createPrintDocumentAdapter(titre);
                PrintAttributes attrs = new PrintAttributes.Builder()
                        .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                        .build();
                pm.print(titre, adapter, attrs);
                call.resolve();
            } catch (Exception e) {
                call.reject("Impression impossible : " + e.getMessage());
            }
        });
    }
}
