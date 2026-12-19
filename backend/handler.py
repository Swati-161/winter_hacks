"""AWS Lambda entrypoint."""

from app import handle_event


def lambda_handler(event, context):
    return handle_event(event)
