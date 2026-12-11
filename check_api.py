
from gradio_client import Client

SPACE = "KumarjitC/indoor-plant-disease-gradio-app"

print("Connecting to LeafCare AI model...")
client = Client(SPACE)

print("\nAvailable API endpoints:")
client.view_api()

