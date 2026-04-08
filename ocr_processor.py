import os, sys, json, re
import mysql.connector
from google import genai
from PIL import Image, ImageEnhance
from thefuzz import process, fuzz

# --- CONFIGURATION ---
DB_CONFIG = {
    "host": "localhost",
    "user": "root",
    "password": "password",
    "database": "ledger_db"
}

def normalize_code(text):
    """
    Cleans Product Codes. Converts 'V-202' -> 'V202'.
    """
    if not text: return ""
    return re.sub(r'[-\s]', '', str(text)).upper()

def normalize_company_match(text):
    """
    Removes ALL spaces and non-alphanumeric characters for pure character comparison.
    'Suder Shan Fab' -> 'SUDERSHANFAB'
    """
    if not text: return ""
    return re.sub(r'[^A-Z0-9]', '', str(text).upper())

def get_db_data(table, column):
    """Universal DB fetcher. Safely retrieves existing names."""
    try:
        conn = mysql.connector.connect(**DB_CONFIG)
        cursor = conn.cursor()
        cursor.execute(f"SELECT {column} FROM {table}")
        data = [row[0] for row in cursor.fetchall()]
        conn.close()
        return data
    except Exception as e:
        print(f"DB Error ({table}): {e}", file=sys.stderr)
        return []

def process_ocr(file_path):
    client = genai.Client(api_key=os.environ.get("GEMINI_API_KEY"))
    
    try:
        # 1. Image Enhancement (Boosts handwriting visibility)
        img = Image.open(file_path)
        img = ImageEnhance.Contrast(img).enhance(2.0).save("temp_enhanced.jpg")

        # 2. Strict AI Extraction Protocol
        prompt = """
        Extract handwritten invoice data carefully.
        - 'extractedName': Read the top header carefully (e.g., Sudershan Fab).
        - 'extractedDate': Convert to YYYY-MM-DD.
        - 'items': For 'Product', look specifically for alphanumeric codes (e.g., V203, TP671).
        Return JSON: 
        {
          "extractedName": "string",
          "extractedDate": "YYYY-MM-DD",
          "items": [{"Product": "string", "Quantity": int, "Rate": int}],
          "grandTotal": int
        }
        """

        with open("temp_enhanced.jpg", "rb") as f:
            response = client.models.generate_content(
                model="gemini-2.5-flash",
                contents=[prompt, Image.open(f)],
                config={'response_mime_type': 'application/json'}
            )
        
        data = json.loads(response.text)

        # --- STEP 3: ADVANCED COMPANY MATCHING (Space-Agnostic) ---
        existing_companies = get_db_data("companies", "name")
        ocr_company = data.get("extractedName", "")
        
        if ocr_company and existing_companies:
            cleaned_ocr = normalize_company_match(ocr_company)
            
            # Create a dictionary mapping the "squished" names back to their real database names
            # Example: {"SUDERSHANFAB": "Sudershan Fab"}
            db_map = {normalize_company_match(c): c for c in existing_companies if c}
            
            if cleaned_ocr and db_map:
                # Compare the pure alphabets using fuzz.ratio (direct character matching)
                best_match_clean, score = process.extractOne(cleaned_ocr, list(db_map.keys()), scorer=fuzz.ratio)
                
                # 80% threshold on pure characters handles minor spelling mistakes
                # while ignoring spacing completely.
                if score >= 80:
                    data["extractedName"] = db_map[best_match_clean]

        # --- STEP 4: PRODUCT MATCHING (90% Threshold) ---
        existing_products = get_db_data("inventory", "product_name")
        
        if "items" in data:
            for item in data["items"]:
                raw_name = item.get("Product", "")
                normalized = normalize_code(raw_name)
                
                if existing_products and normalized:
                    match, score = process.extractOne(normalized, existing_products, scorer=fuzz.token_sort_ratio)
                    if score >= 90:
                        item["Product"] = match
                        item["is_match"] = True
                    else:
                        item["Product"] = normalized
                        item["is_match"] = False
                else:
                    item["Product"] = normalized
                    item["is_match"] = False
                    
        return data
        
    except Exception as e:
        return {"error": str(e)}

if __name__ == "__main__":
    if len(sys.argv) > 1:
        # Generate the final result
        result = process_ocr(sys.argv[1])
        
        # Write strictly to stdout and flush buffer to prevent JSON parse crashes in Node
        sys.stdout.write(json.dumps(result))
        sys.stdout.flush()