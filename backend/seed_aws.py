"""Seed DynamoDB tables for a deployed FeastForward stack."""

from __future__ import annotations

import os

import boto3


def main() -> None:
    stack = os.environ.get("STACK_NAME", "feastforward")
    region = os.environ.get("AWS_REGION", "ap-south-1")
    cloudformation = boto3.client("cloudformation", region_name=region)
    outputs = {
        item["OutputKey"]: item["OutputValue"]
        for item in cloudformation.describe_stacks(StackName=stack)["Stacks"][0]["Outputs"]
    }
    os.environ["STORAGE"] = "dynamodb"
    os.environ["DEMO_MODE"] = "true"
    os.environ["AWS_REGION"] = region
    os.environ["USERS_TABLE"] = outputs["UsersTableName"]
    os.environ["NGOS_TABLE"] = outputs["NgosTableName"]
    os.environ["DONATIONS_TABLE"] = outputs["DonationsTableName"]
    os.environ["ALLOCATIONS_TABLE"] = outputs["AllocationsTableName"]
    os.environ["IDEMPOTENCY_TABLE"] = outputs["IdempotencyTableName"]
    os.environ["VOLUNTEERS_TABLE"] = outputs["VolunteersTableName"]
    os.environ["NOTIFICATIONS_TABLE"] = outputs["NotificationsTableName"]
    os.environ["AGENT_EVENTS_TABLE"] = outputs["AgentEventsTableName"]

    import importlib
    import config
    import store

    importlib.reload(config)
    store._STORE = None
    db = store.get_store()
    print("users", len(db.list_users()))
    print("ngos", len(db.list_ngos()))
    print("volunteers", len(db.list_volunteers()))
    print("donations", len(db.list_donations()))
    print("api", outputs["ApiUrl"])


if __name__ == "__main__":
    main()
